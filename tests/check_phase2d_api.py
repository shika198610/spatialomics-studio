"""Verify new endpoints against genuine published matrices across all six slices."""
import argparse
import json
from pathlib import Path
from time import perf_counter
from urllib.request import Request, urlopen

import numpy as np

from backend.datasets import load_modality, source_key
from backend.registry import FACTS, SPECS


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url",default="http://127.0.0.1:8000")
    parser.add_argument("--save",type=Path)
    args = parser.parse_args()
    timings = []

    def post(operation,payload):
        started=perf_counter()
        proxy=Request(args.url+"/api/"+operation,json.dumps(payload).encode(),{"Content-Type":"application/json"})
        with urlopen(proxy,timeout=210) as response:
            result=json.load(response)
        return result,round((perf_counter()-started)*1000,1)

    for dataset,descriptor in SPECS.items():
        clustered,_=post("clustering",{"dataset":dataset,"clusters":8})
        ids,labels=clustered["positions"],np.asarray(clustered["labels"])
        assert len(ids)==FACTS[dataset]["count"]
        for modality in descriptor["modalities"]:
            name=modality["id"]
            params={"dataset":dataset,"modality":name,"limit":10,
                    "labels":labels.tolist(),"position_ids":ids,"groups":8,"cluster":0}
            summary,elapsed=post("features",params)
            cached,cached_elapsed=post("features",params)
            assert cached["cached"] and summary["features"]==cached["features"]
            assert summary["source_features"]==FACTS[dataset]["dimensions"][name]
            assert summary["positions"]==ids and len(summary["features"])>0
            first=summary["features"][0]
            payload,column_elapsed=post("feature",{"dataset":dataset,"modality":name,"column":first["column"]})
            matrix=load_modality(source_key(dataset),name).matrix
            actual=matrix[:,first["column"]].toarray().ravel()
            np.testing.assert_array_equal(payload["values"],actual)
            np.testing.assert_allclose(first["means"],[np.mean(actual[labels==i],dtype=np.float64) for i in range(8)])
            np.testing.assert_allclose(first["detection"],[np.mean(actual[labels==i]>0) for i in range(8)])
            region,region_elapsed=post("region",{"dataset":dataset,"modality":name,"limit":10,"region":ids[::7]})
            assert region["groups"]==[len(ids)-len(ids[::7]),len(ids[::7])]
            timings.append({"dataset":dataset,"modality":name,"positions":len(ids),"features":summary["source_features"],
                            "eligible":summary["eligible_features"],"summary_ms":elapsed,"cached_ms":cached_elapsed,
                            "column_ms":column_elapsed,"region_ms":region_elapsed})
            print("PASS",timings[-1],flush=True)
    if args.save:
        args.save.parent.mkdir(parents=True,exist_ok=True)
        args.save.write_text(json.dumps(timings,indent=2),encoding="utf8")


if __name__=="__main__":
    main()
