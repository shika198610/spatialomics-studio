# SpatialOmics Studio · Phase 2A.1 验收报告

## 改动

- 顶部导航与分段控件使用共享滑动指示器。路由立即更新，新页面以 250 ms 淡入和 5 px 位移进入。
- 导航项、按钮、数据入口和可操作图标统一了悬停、按压和键盘焦点。主按钮按压缩至 97.5%，数据入口的背景、边框与箭头协同变化。
- 数据集菜单、显示变换菜单、特征搜索和位点提示均有开合反馈。原生菜单在支持 `::picker(select)` 的浏览器中动画开合。关闭的特征浮层与检查器立即退出焦点顺序。
- 工作台左右面板连续过渡，切片和模态以淡入反馈状态变化。减少动态效果模式即时更新，保留功能颜色和键盘焦点。

时长和两条缓动曲线已统一为 [Motion Design 规范](DESIGN_SYSTEM.md#motion-design--phase-2a1)。实现以 React 和 CSS 为主，参考了 React Bits Strands 官方预览中指针进入与离开时的缓动。新增运行时依赖数为 0。[Strands](https://www.reactbits.dev/animations/strands) · [Linear](https://linear.app/) · [CartoScope](https://cartoscope.app/)

## 浏览器验收

- `npm run build` 通过 TypeScript 严格检查及 Vite 生产构建。
- Chrome 158 的实际输入测试采样了导航指示器、路由、主按钮、分段控件、原生菜单、特征浮层、位点 Tooltip 及左右面板的插值帧，并校验结束状态、键盘焦点与减少动态效果。
- 原 Phase 2A 回归测试通过，覆盖三个切片、双视图、画布交互、双语、空数据恢复和首页视频。开发版回归及生产版专项测试未捕获页面和控制台错误。
- Safari、Firefox 与真实触屏设备未专项验证。浏览器不支持可自定义选择器时，原生菜单照常使用。

在启动的开发或生产站点上运行 `node tests/motion.mjs` 可复测。设置 `STUDIO_URL` 可指定生产地址。设置 `STUDIO_RECORD=1` 并配置 Playwright FFmpeg 后可重新录制。

[16.36 秒实际交互录屏](screenshots/phase2a1/micro-interactions.webm) · WebM，1440×900，25 fps。展示导航、悬停与按压、数据集选择、单图和双图切换、特征搜索及面板折叠。

Phase 2A.1 已交付，等待负责人确认。首页演示视频的镜头优化留至最终视觉优化阶段。
