# SpatialOmics Studio Product Tour

[简体中文](PRODUCT_TOUR.zh-CN.md) · [Live demo](https://47.76.105.236/) · [Datasets](https://47.76.105.236/#/datasets) · [Teacher's guide (中文)](COURSE_DEMO.zh-CN.md) · [Full course walkthrough](showcase/course-demo.mp4)

Follow one human lymph node section through expression browsing, neighborhood analysis, clustering and comparison. Six public tissue sections cover RNA with protein, ATAC or histone measurements. The course demo is scheduled to stop on **10 January 2027 at 23:00 China Standard Time (UTC+8)**.

## 1. Explore spatial expression

Find where a gene or protein signal occurs on the tissue. Switch between the RNA and protein layers, choose a feature, then select a spot in the paired view. Both views identify the same measured spot. Smart snapping helps pick a nearby position on a dense canvas. Each view has its own expression legend.

[Open the lymph node workbench](https://47.76.105.236/#/workspace/hln) → **Explore** · [Watch or download the Explore clip](showcase/01-explore.mp4) · [Full-size screenshot](screenshots/paper-platform/explore.png)

## 2. Graph Lab

Investigate whether spots close together in the tissue also have similar molecular profiles. Select a real spot, change **K**, and compare the spatial and assay graphs. The difference view identifies edges unique to either graph and edges shared by both. Switch to the Jaccard map for whole-section overlap and to Network View to inspect local directed edges. Network positions are a graph layout. Tissue positions are shown in the spatial view.

![Graph Lab showing paired outgoing neighborhoods at a selected spot](screenshots/paper-platform/graph-lab-spatial.png)

[Open the lymph node workbench](https://47.76.105.236/#/workspace/hln) → **Graph Lab** · [Watch or download the Graph Lab clip](showcase/02-graph-lab.mp4) · [Network view](screenshots/paper-platform/graph-lab-network.png) · [Jaccard map](screenshots/paper-platform/graph-lab-jaccard.png)

<details>
<summary>Show the short animation</summary>

![Graph Lab switching from a spatial overlap map to a local network](showcase/02-graph-lab-preview.gif)

</details>

## 3. Multimodal clustering

Check which groups appear when both modalities contribute to the partition. Choose K-means and weighted fusion. Change the weights or seed and run the analysis. Inspect paired tissue and UMAP views, then use the cluster feature panel to look up a measured feature and compare its distribution. The feature summaries support exploration of predicted groups.

[Open the lymph node workbench](https://47.76.105.236/#/workspace/hln) → **Clustering** · [Watch or download the clustering clip](showcase/03-clustering.mp4) · [Spatial and UMAP views](screenshots/paper-platform/clustering.png) · [Cluster features](screenshots/paper-platform/clustering-feature-analysis.png)

## 4. Compare partitions

See which spots stay together when moving from RNA or protein alone to weighted fusion. Compare the three spatial panels, then open the overlap matrix or Sankey view. The matrix and flow widths count shared spots. **Aligned Colors** matches displayed cluster colors using shared positions. The original cluster labels are preserved and remain available in exports.

[Open the lymph node workbench](https://47.76.105.236/#/workspace/hln) → **Compare** · [Watch or download the comparison clip](showcase/04-compare.mp4) · [Spatial panels](screenshots/paper-platform/compare-spatial.png) · [Overlap matrix](screenshots/paper-platform/compare-overlap.png) · [Sankey view](screenshots/paper-platform/compare-sankey.png)

## 5. ROI and reproducible workflow

Draw a rectangle or lasso on the tissue, name the region and save it. The workbench keeps module state independent by default. To reuse the same selection, send the ROI to another module or enable ROI linking in the workbench toolbar. Restore a recorded run from **Analysis history** and use **Export data** for available spot IDs, labels and parameters. Saved ROIs and history are browser-local.

[Open the lymph node workbench](https://47.76.105.236/#/workspace/hln) · [Watch or download the ROI clip](showcase/05-roi-workflow.mp4) · [ROI transfer screenshot](screenshots/paper-platform/roi-workflow.png) · [Export guide](EXPORT_GUIDE.md)

## 6. Learn and guided tasks

Use **Quick Start**, **Guided Workflows**, **Analysis Examples** or **Scientific Methods** according to the task. Open a guided task to see the instruction alongside the real workbench. A completed operation can advance the tutorial. **Next** lets users step through instructions manually. The examples open actual data with recorded settings.

[Open Learn](https://47.76.105.236/#/learn) · [Watch or download the Learn clip](showcase/06-learn.mp4) · [Learn overview](screenshots/paper-platform/learn.png) · [Guided task screenshot](screenshots/paper-platform/guided-tutorial.png)

## Case study: human lymph node

**Question.** At a selected tissue position, do nearby spots in tissue coordinates also appear in the protein neighborhood? How does the predicted partition change when RNA and protein contribute equally?

1. Open [Human Lymph Node](https://47.76.105.236/#/workspace/hln), **3,484 paired sites** from [PRAGA v2](https://doi.org/10.5281/zenodo.14591305). In **Explore**, search RNA for `CD3E` and choose the measured protein feature `CD163`. Use the paired spatial view to inspect the same position in both layers. Read the legends separately.
2. In **Graph Lab**, set **K = 12** and compare **Spatial** with **Protein**. Select a spot and record its ID, shared neighbors and per-spot Jaccard value. The archived whole-section comparison reports a mean of **0.04119** and **49.45%** of sites with no overlap under these settings.
3. In **Clustering**, use **K-means**, **6 clusters**, **seed 42** and **RNA:protein = 50:50**. View the partition in tissue coordinates and UMAP. Restore the same configuration in Analysis history when available.
4. In **Compare**, inspect RNA, protein and 50:50 fusion on the same position set. The archived adjusted Rand index is **0.4918** for fusion versus RNA and **0.4213** for fusion versus protein. Check the overlap matrix or Sankey view to find the groups behind each correspondence.
5. Save a named ROI and explicitly send or link it to the next module. Export the ROI's positions, clustering labels and parameters. Use the tables and figures together to document the run.

This case demonstrates how to inspect agreement and rerun a recorded analysis. The six released slices lack verified spot-level reference labels for measuring biological accuracy. [Frozen experiment tables and checksums](experiments/phase3a/) · [Evaluation methods and limitations](PAPER_MATERIALS.md)

## Recordings and figures

The clips use captured workbench operations on the released data. Cuts remove waiting or move between views. A cut gives no measurement of processing speed. Open any video link and choose **Download raw file** if GitHub displays a file page. The [full 3:08 recording](showcase/course-demo.mp4) was captured before the public release. Its closing note reflects the recording date. Use the live links in this guide for the published project.

[Clip sources, durations and editing notes](showcase/README.md) · [High-resolution screenshots and suggested figure captions](screenshots/paper-platform/README.md) · [Complete local edition](../README.md#quick-start)
