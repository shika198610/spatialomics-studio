"""Descriptive, sparse summaries of published X on verified position sets."""
from functools import lru_cache

import numpy as np

from backend.datasets import load_modality, modality_spec, positions
from backend.registry import AnalysisError
from backend.task_status import stage, steps, step_done


def validate_partition(canonical, supplied, labels, count):
    if list(canonical) != supplied:
        raise AnalysisError("position_mismatch", "Partition position IDs or their order differ from the verified slice.")
    if len(labels) != len(canonical) or any(label < 0 or label >= count for label in labels):
        raise AnalysisError("invalid_partition", "Supply one valid cluster label per position.")
    return np.asarray(labels, dtype=np.int16)


def sparse_moments(matrix, labels, count):
    """Implicit zeros contribute to group sizes; only positive entries are detected."""
    sizes = np.bincount(labels, minlength=count)
    width = matrix.shape[1]
    sums = np.zeros((count, width), dtype=np.float64)
    detections = np.zeros((count, width), dtype=np.int32)
    for group in range(count):
        members = np.flatnonzero(labels == group)
        for start in range(0,len(members),128):
            block = matrix[members[start:start+128]]
            sums[group] += np.asarray(block.sum(axis=0,dtype=np.float64)).ravel()
            detections[group] += np.bincount(block.indices[block.data>0],minlength=width).astype(np.int32)
    return sizes, sums, detections


@lru_cache(maxsize=2)
def moments(key, modality, partition, count):
    stage("load_source", modality)
    source = load_modality(key, modality)
    stage("feature_statistics", modality)
    return sparse_moments(source.matrix, np.asarray(partition), count)


def detail(key, config, tissue):
    stage("load_source", config.modality)
    source = load_modality(key, config.modality)
    if config.column >= source.matrix.shape[1]:
        raise AnalysisError("unknown_feature", "Feature column is outside the published matrix.")
    stage("feature_values", config.modality)
    column = config.column
    return {"modality":config.modality, "column":column, "id":source.feature_ids[column],
            "name":source.names[column], "units":"published_x",
            "values":source.matrix[:,column].toarray().ravel().tolist()}


def search(key, config):
    stage("load_source", config.modality)
    source = load_modality(key, config.modality)
    term = config.query.strip().casefold()
    exact, partial = [], []
    if term:
        for column, (name, identifier) in enumerate(zip(source.names, source.feature_ids, strict=True)):
            name, identifier = name.casefold(), identifier.casefold()
            if term == name or term == identifier:
                exact.append(column)
            elif term in name or term in identifier:
                partial.append(column)
        matches = exact + partial
    else:
        matches = range(len(source.names))
    columns = matches[config.offset:config.offset + 30]
    return {"modality": config.modality, "total": len(matches), "offset": config.offset,
            "features": [{"column": column, "name": source.names[column], "id": source.feature_ids[column]}
                         for column in columns]}


def summarize(key, config, tissue):
    selector = getattr(config, "region", None)
    if selector is None:
        labels = validate_partition(tissue.ids, config.position_ids, config.labels, config.groups)
        groups, focal = config.groups, config.cluster
    else:
        index = set(tissue.ids)
        if len(set(selector)) != len(selector) or not set(selector) <= index:
            raise AnalysisError("position_mismatch", "ROI position IDs must be unique and belong to this slice.")
        selected = set(selector)
        labels = np.fromiter((int(spot in selected) for spot in tissue.ids), dtype=np.int16)
        groups, focal = 2, 1
    if focal >= groups:
        raise AnalysisError("invalid_partition", "The selected group is outside the partition.")

    steps(2)
    sizes, sums, detected = moments(key, config.modality, tuple(labels), groups)
    step_done()
    stage("feature_ranking", config.modality)
    source = load_modality(key, config.modality)
    n, outside = int(sizes[focal]), len(labels)-int(sizes[focal])
    total, prevalence = sums.sum(axis=0), detected.sum(axis=0)
    minimum = 2 if modality_spec(key.dataset, config.modality)["type"] in {"atac","histone"} else 1
    eligible = (prevalence >= minimum)
    if config.query:
        term = config.query.casefold()
        eligible &= np.fromiter((term in name.casefold() or term in ident.casefold()
                                 for name,ident in zip(source.names,source.feature_ids,strict=True)), dtype=bool)
    columns = np.flatnonzero(eligible)
    rows = []
    if n and outside and len(columns):
        within = sums[focal] / n
        rest = (total-sums[focal]) / outside
        delta = within-rest
        nonconstant = np.ptp(np.divide(sums,sizes[:,None],out=np.zeros_like(sums),
                                     where=sizes[:,None]>0)[sizes>0],axis=0)>0
        columns = columns[nonconstant[columns]]
        ranked = columns[np.argsort(-delta[columns],kind="stable")[:config.limit]]
        for col in ranked:
            rows.append({"column":int(col), "id":source.feature_ids[col], "name":source.names[col],
                         "inside":float(within[col]), "outside":float(rest[col]), "delta":float(delta[col]),
                         "inside_detected":float(detected[focal,col]/n),
                         "outside_detected":float((prevalence[col]-detected[focal,col])/outside),
                         "means":[float(sums[i,col]/size) if size else None for i,size in enumerate(sizes)],
                         "detection":[float(detected[i,col]/size) if size else None for i,size in enumerate(sizes)]})
    return {"modality":config.modality, "groups":sizes.tolist(), "target":focal, "units":"published_x",
            "source_features":int(source.matrix.shape[1]), "eligible_features":len(columns),
            "detection_threshold":0, "minimum_detected":minimum, "features":rows}
