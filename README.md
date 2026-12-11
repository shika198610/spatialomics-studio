<img src="public/mark.svg" width="44" height="44" alt="SpatialOmics Studio logo" />

# SpatialOmics Studio

An interactive workbench for comparing paired molecular measurements on the same tissue section. Trace a spot from expression and molecular neighbors through a fusion analysis, then export the positions and parameters behind the result.

**[v1.0.0](https://github.com/shika198610/spatialomics-studio/releases/tag/v1.0.0)** · [MIT license](LICENSE)

[Live demo](https://47.76.105.236/) · **[Product Tour](docs/PRODUCT_TOUR.md)** · [Documentation](#documentation) · [Quick start](#quick-start) · [简体中文](README.zh-CN.md)

[![Real workbench captures: expression, neighborhoods, multimodal clustering, and partition overlap](docs/screenshots/paper-platform/platform-overview.png)](docs/PRODUCT_TOUR.md)

The course demo runs the v0.5.2 interface and is scheduled to shut down on **10 January 2027 at 23:00 China Standard Time (UTC+8)**. It supports real KNN, K-means, fusion, UMAP, interpretation, comparisons and exports. The complete local edition additionally supports H5AD import, local dataset archiving and spectral clustering.

## Research workflows

- **Explore** paired spatial expression, search features, and select or save regions of interest.
- **Graph Lab** compares exact spatial and assay KNN graphs, real local network topology, and whole-section neighborhood Jaccard similarity.
- **Clustering** combines modality-specific representations with user-defined weights, explores real cluster features and ROI statistics, and visualizes assignments in tissue coordinates and UMAP.
- **Compare** links partition overlays, overlap heatmaps, Sankey diagrams and matched spatial differences. Learn includes eight guided tasks. Analysis history and data, configuration and figure exports support repeatable work.

## See the workbench in action

| Short recording | What to look for |
| --- | --- |
| [Graph Lab](docs/showcase/02-graph-lab.mp4) | Select a real spot, vary K and compare its outgoing neighborhoods in tissue and feature space. |
| [Clustering](docs/showcase/03-clustering.mp4) | See a joint partition in tissue coordinates and UMAP, then inspect measured features. |
| [Compare](docs/showcase/04-compare.mp4) | Follow shared spots from a spatial partition to the overlap matrix and Sankey diagram. |

[All six short recordings and a human lymph node case study](docs/PRODUCT_TOUR.md) · [Teacher's 5–10 minute guide (中文)](docs/COURSE_DEMO.zh-CN.md) · [Full 3:08 walkthrough](docs/showcase/course-demo.mp4)

## Data

**Six real tissue slices · 38,882 paired spots · four omics categories · four workspace modules**

| Slice | Paired spots | Modalities | Source record |
| --- | ---: | --- | --- |
| Human lymph node | 3,484 | RNA + protein | [PRAGA v2](https://doi.org/10.5281/zenodo.14591305) |
| Mouse spleen | 2,568 | RNA + protein | [SpatialGlue v3](https://doi.org/10.5281/zenodo.10362607) |
| Mouse thymus | 4,697 | RNA + protein | [SpatialGlue v3](https://doi.org/10.5281/zenodo.10362607) |
| Mouse brain P22 | 9,215 | RNA + ATAC | [mTopic v2](https://doi.org/10.5281/zenodo.15471869) |
| Mouse brain P22 | 9,370 | RNA + H3K27ac | [mTopic v2](https://doi.org/10.5281/zenodo.15471869) |
| Mouse brain P22 | 9,548 | RNA + H3K4me3 | [mTopic v2](https://doi.org/10.5281/zenodo.15471869) |

The bundled browser layers provide immediate exploration. The download script retrieves the versioned source matrices used for full feature queries and scientific analyses. Source records, transformation details and attribution are documented separately. [Data provenance](docs/DATASET.md) · [Data licenses](docs/DATA_LICENSES.md)

## Experimental evidence

Phase 3A used the **v0.5.1 scientific baseline**. It records **264 clustering configurations, 227 valid runs, 35 spectral timeouts, 2 spectral runs with fewer clusters than requested, and 108 whole-section neighborhood comparisons**. The v0.5.2 product refinement and v1.0.0 packaging are separate from those frozen results. [Results and checksums](docs/experiments/phase3a/) · [Evaluation and limitations](docs/PAPER_MATERIALS.md)

## Quick start

Use Node.js 22.12 or later, Python 3.12 and curl. Run commands from the repository root. The 2-vCPU, 4-GiB cloud instance was verified for the course demo. The complete local edition has no validated minimum beyond that deployment observation, and large local imports can need more RAM and disk.

### Windows

```powershell
npm.cmd ci
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
./.venv/Scripts/python.exe scripts/download_data.py
npm.cmd run build
```

Double-click [Start SpatialOmics Studio.bat](<Start SpatialOmics Studio.bat>) and open [localhost:4195](http://127.0.0.1:4195/). Use the [stop](<Stop SpatialOmics Studio.bat>) and [restart](<Restart SpatialOmics Studio.bat>) scripts as needed.

### Linux or macOS

```sh
npm ci
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python scripts/download_data.py
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In a second terminal run `npm run dev -- --port 5173 --strictPort` and open [localhost:5173](http://127.0.0.1:5173/). For bundled expression browsing alone, `npm ci` and the frontend command are sufficient.

### Docker Compose

After obtaining the source matrices, run the following on a host with Docker Engine and Compose v2. On Windows use the corresponding `.venv/Scripts/python.exe` interpreter.

```sh
.venv/bin/python -m scripts.stage_public_data
docker compose config --quiet
docker compose up -d --build --wait
curl -f http://127.0.0.1:8080/api/health
```

Open [localhost:8080](http://127.0.0.1:8080/) for the restricted same-origin mode. For data permissions, HTTPS and operation, see the [deployment guide](docs/DEPLOYMENT_GUIDE.md).

## Architecture and reproducibility

![SpatialOmics Studio architecture](docs/figures/phase3a/fig01-architecture.png)

The browser renders the spatial and scientific views. In the local edition, FastAPI uses the source matrices directly. The public edition serves React through a reverse proxy and places a bounded FastAPI gateway in front of an isolated scientific worker. Docker packages the services, while the analysis reads verified source matrices and uses bounded in-memory caches.

Agreement between model partitions is descriptive. The six slices lack verified spot-level reference annotations for accuracy claims. A high neighborhood Jaccard score indicates shared neighbors under the chosen graph definitions.

## Documentation

[Product Tour](docs/PRODUCT_TOUR.md) · [Publication screenshots](docs/screenshots/paper-platform/README.md) · [Frozen scientific figures](docs/PAPER_FIGURE_INDEX.md) · [User guide](docs/USER_GUIDE.md) · [Advanced analysis](docs/ADVANCED_ANALYSIS.md) · [Scientific methods](docs/ALGORITHMS.md) · [API](docs/API.md) · [H5AD import](docs/IMPORT_GUIDE.md) · [Exports](docs/EXPORT_GUIDE.md) · [Contributing](CONTRIBUTING.md)

## Citation and license

Cite the software version using [CITATION.cff](CITATION.cff) and the study and release records of the datasets used. We thank the data depositors and underlying studies for making the experiments reproducible. MIT covers the original project source. Data, scientific previews, fonts and dependencies retain their applicable licenses and attribution. [Data licenses](docs/DATA_LICENSES.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
