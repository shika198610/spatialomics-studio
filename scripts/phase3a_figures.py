"""Generate publication SVG and 300 dpi PNG from the Phase 3A result tables."""
import argparse
import csv
import gzip
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import BoundaryNorm, ListedColormap
from matplotlib.patches import FancyArrowPatch


SHORT = {"hln":"Human lymph node","spleen":"Mouse spleen","thymus":"Mouse thymus",
         "brain-atac":"Brain / ATAC","brain-h3k27ac":"Brain / H3K27ac","brain-h3k4me3":"Brain / H3K4me3"}
COLOR = {"m1":"#316a92","m2":"#a85b2e","w50":"#377b63"}
plt.rcParams.update({"font.family":"DejaVu Sans","font.size":9,"axes.spines.top":False,"axes.spines.right":False,
                     "svg.fonttype":"none","axes.titlesize":10,"axes.labelsize":9,"legend.frameon":False})


def rows(path):
    reader = gzip.open if path.suffix==".gz" else open
    with reader(path,"rt",encoding="utf8",newline="") as stream:
        return list(csv.DictReader(stream))


def save(fig, output, name):
    for extension in ("svg","png"):
        fig.savefig(output/f"{name}.{extension}", dpi=300, facecolor="white",
                    bbox_inches="tight", metadata={"Date":None} if extension=="svg" else None)
    plt.close(fig)


def architecture(output):
    fig, ax = plt.subplots(figsize=(10,4))
    ax.set(xlim=(0,10), ylim=(0,4))
    ax.axis("off")
    nodes = [(1.1,2.9,"Source releases\nH5AD / H5MU"),(1.1,1.25,"Browse assets\nVerified IDs + x/y"),
             (3.7,2.9,"FastAPI analysis\nAdapters → aligned scores\nKNN · clustering · UMAP"),
             (6.1,2.9,"Shared workspace state\nSlice · position ID · ROI"),
             (8.7,2.9,"React views\nExplore · Graph Lab\nClustering · Compare"),
             (6.1,1.25,"Browser persistence\nHistory · saved ROI"),
             (8.7,1.25,"Guide + exports\nVerified action events\nSVG · PNG · CSV · JSON")]
    for x,y,label in nodes:
        ax.text(x,y,label,ha="center",va="center",linespacing=1.45,
                bbox={"boxstyle":"round,pad=.65","facecolor":"#f6f7fa","edgecolor":"#a9b1be","linewidth":.9})
    for a,b in [((2,2.9),(2.6,2.9)),((2,1.25),(5.12,2.6)),((4.75,2.9),(5.13,2.9)),
                ((7.16,2.9),(7.65,2.9)),((6.1,2.49),(6.1,1.65)),((8.7,2.35),(8.7,1.82))]:
        ax.add_patch(FancyArrowPatch(a,b,arrowstyle="-|>",color="#59667b",mutation_scale=11,lw=.9))
    ax.text(5,.28,"Same-origin API · Result and position versions checked at analysis boundaries",ha="center",color="#555d69")
    save(fig,output,"fig01-architecture")


def internal(data, output, manifest):
    records=rows(data/"metrics.csv")
    selected=[r for r in records if "primary" in r["purpose"] and r["status"]=="ok"]
    fig, axes=plt.subplots(1,2,figsize=(11,4.8),sharey=True,layout="constrained")
    for ax,metric,title in zip(axes,("silhouette","spatial_excess"),("Shared-space silhouette","Spatial same-label excess")):
        largest=max(float(r[metric]) for r in selected)
        smallest=min(0,min(float(r[metric]) for r in selected))
        ax.axvline(0,c="#a1a1aa",lw=.8)
        for i,name in enumerate(manifest):
            for j,mode in enumerate(COLOR):
                for r in selected:
                    if (name,mode)==(r["dataset"],r["input"]):
                        ax.scatter(float(r[metric]),i+(j-1)*.19,s=38,c=COLOR[mode],
                                   marker="o" if r["algorithm"]=="kmeans" else "s",
                                   alpha=.75 if r["algorithm"]=="kmeans" else .52)
        ax.set(yticks=list(range(len(manifest))),yticklabels=[SHORT[name] for name in manifest],
               xlim=(smallest-.025,largest+.045),title=title)
        ax.grid(axis="x",alpha=.2)
    axes[0].invert_yaxis()
    handles=[axes[1].scatter([],[],color=COLOR[m],label=label) for m,label in
             zip(COLOR,("RNA","Paired assay","50:50 fusion"))]
    handles += [axes[1].scatter([],[],c="#333333",marker=marker,label=label)
                for marker,label in [("o","K-means"),("s","Spectral")]]
    axes[1].legend(handles=handles,loc="best",fontsize=8)
    save(fig,output,"fig02-primary-metrics")


def sensitivity(data, output, manifest):
    records=rows(data/"metrics.csv")
    comparisons=rows(data/"comparisons.csv")
    fig, axes=plt.subplots(2,3,figsize=(10.4,6.3),sharex=True,sharey=True,layout="constrained")
    for name, ax in zip(manifest,axes.flat):
        for method,pattern in [("kmeans","o-"),("spectral","s--")]:
            all_rows=sorted((r for r in records if r["dataset"]==name and r["algorithm"]==method and
                             "weight" in r["purpose"]),key=lambda row:float(row["weight_m1"]))
            ax.plot([float(r["weight_m1"])*100 for r in all_rows],
                    [float(r["silhouette"]) if r["status"]=="ok" else np.nan for r in all_rows],
                    pattern,label=method,color="#316a92" if method=="kmeans" else "#a85b2e",ms=4)
        ax.set_title(SHORT[name]); ax.set_xticks([0,25,50,75,100]); ax.grid(alpha=.2)
    axes[0,0].legend(loc="best")
    fig.supxlabel("RNA weight (%)");fig.supylabel("Silhouette in the fixed 50:50 evaluation space")
    save(fig,output,"fig03-weight-sensitivity")
    fig, ax=plt.subplots(figsize=(9,4),layout="constrained")
    for i,name in enumerate(manifest):
        for j,method in enumerate(("kmeans","spectral")):
            values=[float(r["ari"]) for r in comparisons if r["dataset"]==name and
                    r["kind"]=="seed_stability" and f"-{method}-" in r["run_a"]]
            if values:
                ax.boxplot(values,positions=[i+(.18 if j else -.18)],widths=.25,patch_artist=True,
                    boxprops={"facecolor":("#a85b2e" if j else "#316a92"),"alpha":.55},medianprops={"color":"#1f2937"})
    ax.set(xticks=list(range(len(manifest))),xticklabels=[SHORT[name] for name in manifest],
           ylabel="ARI between predictions from different seeds")
    for label,color in [("K-means","#316a92"),("Spectral","#a85b2e")]:
        ax.plot([],[],lw=5,color=color,alpha=.55,label=label)
    ax.legend(loc="lower left",ncols=2)
    ax.grid(axis="y",alpha=.2)
    save(fig,output,"fig04-seed-stability")


def neighborhoods(data, output, manifest):
    report=rows(data/"neighborhood.csv")
    fig, axes=plt.subplots(2,3,figsize=(10.2,6.5),layout="constrained")
    for name,ax in zip(manifest,axes.flat):
        source=rows(data/f"{name}-jaccard.csv.gz")
        xs,ys,scores=([float(row[field]) for row in source] for field in ("x","y","spatial:m2:k12"))
        summary=next(r for r in report if r["dataset"]==name and r["graph_a"]=="spatial" and r["graph_b"]=="m2" and r["k"]=="12")
        handle=ax.scatter(xs,ys,c=scores,cmap="viridis",vmin=0,vmax=1,marker="o",s=3.5,lw=0,rasterized=False)
        ax.invert_yaxis()
        ax.set_aspect("equal",adjustable="datalim")
        ax.axis("off")
        ax.set_title(f'{SHORT[name]}\nmean {float(summary["mean"]):.4f}, zero {float(summary["zero_share"]):.1%}')
    legend=fig.colorbar(handle,ax=axes[:,2],shrink=.75,pad=.07,label="Outgoing-neighbor Jaccard (fixed 0–1)")
    legend.solids.set_rasterized(False)
    save(fig,output,"fig05-spatial-jaccard")


def example_partitions(data, output):
    records=rows(data/"hln-labels.csv.gz")
    xy=np.asarray([[float(row["x"]),float(row["y"])] for row in records])
    colors=["#3f90da","#ffa90e","#bd1f01","#94a4a2","#832db6","#a96b59"]
    cmap=ListedColormap(colors)
    norm=BoundaryNorm(np.arange(7)-.5,len(colors))
    fig, axes=plt.subplots(1,3,figsize=(10.2,3.12),layout="constrained")
    for ax, mode, title in zip(axes,COLOR,("RNA","Protein","50:50 fusion")):
        labels=[int(row[f"{mode}-kmeans-c6-s42"]) for row in records]
        handle=ax.scatter(*xy.T,c=labels,s=9,vmin=None,cmap=cmap,norm=norm,lw=0)
        ax.set_title(title)
        ax.set_aspect("equal")
        ax.invert_yaxis()
        ax.axis("off")
    legend=fig.colorbar(handle,ax=axes.ravel().tolist(),ticks=range(6),orientation="horizontal",shrink=.51,pad=.06)
    legend.set_ticklabels([str(i) for i in range(1,7)])
    legend.set_label("Partition-local cluster ID")
    fig.suptitle("Human lymph node · K-means · six clusters · seed 42")
    save(fig,output,"fig06-hln-partitions")


def example_topology(data, output):
    nodes=rows(data/"hln-local-nodes.csv")
    edges=rows(data/"hln-local-edges.csv")
    root=next(node["position_id"] for node in nodes if node["center"]=="True")
    observed={node["position_id"]:np.array([float(node["x"]),float(node["y"])]) for node in nodes}
    neighbors=[node for node in observed if node!=root]
    neighbors.sort(key=lambda node:np.arctan2(*(observed[node]-observed[root])[::-1]))
    angles=np.linspace(0,2*np.pi,len(neighbors),endpoint=False)
    radial={node:np.array([np.cos(angle),np.sin(angle)]) for node,angle in zip(neighbors,angles)}
    radial[root]=np.zeros(2)
    colors={"spatial_only":"#a75019","shared":"#17776b","assay_only":"#74499a"}
    ordered={"spatial_only":0,"assay_only":1,"shared":2}
    fig, ax=plt.subplots(figsize=(6.25,6.4),layout="constrained")
    for edge in sorted(edges,key=lambda edge:ordered[edge["membership"]]):
        a,b,c=edge["source_id"],edge["target_id"],edge["membership"]
        incident=root in (a,b)
        ax.add_patch(FancyArrowPatch(radial[a],radial[b],arrowstyle="-|>",mutation_scale=8,
                                    connectionstyle="arc3,rad=.09",shrinkA=8 if a==root else 5,shrinkB=8 if b==root else 5,
                                    linewidth=.8 if incident else .6,color=colors[c],alpha=.8 if incident else .32))
    ax.scatter(*np.asarray(list(radial.values())).T,c="#f4f6f8",edgecolors="#535d69",s=72,lw=.65,zorder=3)
    ax.scatter(0,0,c="#2b65a4",edgecolors="white",s=125,lw=1,zorder=4)
    for color,label in [(colors["spatial_only"],"Spatial only"),(colors["shared"],"Shared"),
                        (colors["assay_only"],"Protein only")]:
        ax.plot([],[],c=color,label=label)
    ax.legend(loc="lower center",ncols=3)
    ax.set(xlim=(-1.13,1.13),ylim=(-1.27,1.14),aspect="equal",
           title=f"Human lymph node · directed induced subgraph · K = 12\n{len(nodes)} positions, {len(edges)} unique directed edges")
    ax.text(0,-1.1,"Radial layout · blue center marks the selected ID",ha="center",va="center",color="#555d69")
    ax.axis("off")
    save(fig,output,"fig07-local-topology")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data",type=Path,default=Path("docs/experiments/phase3a"))
    parser.add_argument("--output",type=Path,default=Path("docs/figures/phase3a"))
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    manifest=json.loads((args.data/"manifest.json").read_text(encoding="utf8"))["datasets"]
    architecture(args.output)
    internal(args.data,args.output,manifest)
    sensitivity(args.data,args.output,manifest)
    neighborhoods(args.data,args.output,manifest)
    example_partitions(args.data,args.output)
    example_topology(args.data,args.output)


if __name__=="__main__":
    main()
