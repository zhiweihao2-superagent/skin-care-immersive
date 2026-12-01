# 肌肤护理 · 沉浸式轻疗愈（Skin Care Immersive）

单文件、零依赖、零构建的 HTML5 肌肤护理 ASMR 小游戏（全部代码在 `index.html`）。

## 特色
- **6 大面部局部特写**：眉边杂毛、鼻尖黑头、下巴舒缓、嘴角胡茬、鼻翼深护、约会前精护
- **Web Audio 程序化 ASMR 音效 + 移动端微震动**
- **局部皮肤弹性形变**：按压凹陷/充血、拔毛毛囊拉起与白根抽出、黑头油脂柱顶出
- **就地操作引导 + 实时情绪陪伴**：环绕进度环、方向虚线箭头、男朋友实时表情气泡
- **绵密泡沫洁面 + 拍干收尾 + 本地星级存档**

## Cloudflare Pages 部署方式
1. 打开 Cloudflare Dashboard → **Workers & Pages** → **创建（Create）** → **Pages** → **连接到 Git**
2. 选择仓库 `zhiweihao2-superagent/skin-care-immersive`（与仓鼠游戏完全独立）
3. 构建设置保持默认即可：
   - **Framework preset**：`None`
   - **Build command**：留空
   - **Build output directory**：`/`（或 `.`）
4. 点击 **Save and Deploy** 即可上线！
