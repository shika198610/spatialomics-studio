# 第三方许可与设计参考

生产预演使用 Nginx 反向代理。Node、Python 和 Nginx 基础镜像附带各组件原许可，镜像重新分发时保留这些声明。项目的 MIT 候选许可证适用于自身源码。六张切片与衍生资源的记录级归属见 [数据授权](docs/DATA_RIGHTS.md)，静态数据保留 [署名文件](public/data/ATTRIBUTION.txt)。[Nginx 许可](https://nginx.org/LICENSE) · [公开部署依赖清单](deploy/requirements.lock.txt)

项目新增界面动效由本项目以 CSS 和浏览器原生 IntersectionObserver 独立实现。Phase 2A 没有新增动画依赖，没有分发 React Bits 和 CartoScope 的组件代码、资产或影片。

|审阅对象|审阅范围|实施取舍|
|---|---|---|
|React Bits Animated Content|2026-12-06 主分支 TS/CSS 版及交互预览，查看 distance、threshold、stagger 与 mount/scroll 参数|使用 CSS 8 px 位移和短错峰，首屏保持可操作|
|React Bits Fade Content|同日主分支 TS/CSS 版及交互预览，查看 fade、mist、duration、once 和 trigger 参数|使用普通淡入与首次进入视口触发|
|React Bits Strands|同日主分支 TS/CSS 版及交互预览，查看 speed、colors、glass、interactive 与帧循环|借鉴平滑加减速的节奏。页面使用实际科学演示作为唯一循环动效|
|CartoScope|公开首页及视频型产品结构|以本项目工作台录制原始内容|

React Bits 主仓库声明 MIT + Commons Clause。上述版本仅用于设计审阅，无组件引入或改写项。本站 CSS 与录制脚本适用本项目 MIT 许可。[React Bits 仓库及许可说明](https://github.com/DavidHDev/react-bits) · [Animated Content](https://www.reactbits.dev/animations/animated-content) · [Fade Content](https://www.reactbits.dev/animations/fade-content) · [Strands](https://www.reactbits.dev/animations/strands) · [CartoScope](https://cartoscope.app/)

Phase 1 依赖版本保留在 [package-lock.json](package-lock.json)。视频编码使用 FFmpeg，仅在开发录制过程中使用。数据和含组织表达的衍生媒体遵循发布记录的归属要求。[数据署名](public/data/ATTRIBUTION.txt) · [项目许可](LICENSE)

Phase 2C.1 本地分发 Fontsource 的 Inter Variable 5.2.8 与 Noto Sans SC Variable 5.3.0 WOFF2，均采用 SIL Open Font License 1.1。[Inter 来源](https://fontsource.org/fonts/inter) · [Noto Sans SC 来源](https://fontsource.org/fonts/noto-sans-sc) · [Inter 许可证](public/licenses/Inter-OFL.txt) · [Noto Sans SC 许可证](public/licenses/Noto-Sans-SC-OFL.txt)

Phase 2D 继续使用现有 React、Lucide、Canvas 与原生 SVG。科学图表、导出和品牌流线由项目实现。连续色阶取 Viridis、Cividis、Plasma、Magma、Inferno 的代表色阶锚点。产品视频从本项目实测脾脏图层采集，由 FFmpeg VP8 编码。[Matplotlib 色阶说明](https://matplotlib.org/stable/users/explain/colors/colormaps.html) · [数据署名](public/data/ATTRIBUTION.txt)

