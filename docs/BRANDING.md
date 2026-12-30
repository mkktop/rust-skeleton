# 应用品牌与启动页

在项目根目录使用 `npm run dev` 启动开发版。模板的「新建项目 → 品牌外观」提供图标、配色和启动页预览。生成独立项目后，可以直接编辑下列配置。

## 更改外观

编辑 `frontend/brand.json`，保存后重新运行开发版或重新构建。

```json
{
  "icon": "mark.svg",
  "accent": "#067967",
  "splash": true,
  "tagline": "记录想法，整理日常"
}
```

| 字段 | 用途 |
| --- | --- |
| `icon` | 指向 `frontend/src/assets/` 内的 `mark.svg` 或 `mark.png`。用于浏览器标签、侧栏和启动页 |
| `accent` | 使用 `blue`、`indigo`、`ocean`、`jade`、`berry` 或六位十六进制颜色。自定义颜色会根据明暗背景调整按钮和文字的亮度 |
| `splash` | 设为 `false` 后构建产物会省略启动页标记 |
| `tagline` | 可选的单行纯文本，最多 64 个字符。留空时只显示图标、应用名和加载指示条 |

启动页跟随系统明暗模式，尊重减少动画偏好。Vue 接管页面时立即移除启动页。主界面按应用设置选择主题。若启动状态查询或主界面模块加载超过 15 秒，应用会显示[恢复页](RELIABILITY.md)。

## 替换图标

使用自己的方形 SVG 或 PNG。向导预览支持最大 4 MiB 的文件。没有自定义图片时，生成器将默认图标的底色同步为选择的主题色。

在已生成的项目中，将新文件放在 `frontend/src/assets/mark.png`，将 `frontend/brand.json` 的 `icon` 设为 `mark.png`。再在项目根目录生成原生图标并构建。使用 SVG 时同时替换配置和命令中的扩展名。

```powershell
npm run tauri -- icon frontend/src/assets/mark.png -o src-tauri/icons
npm run build
```

应用窗口与托盘使用原生应用图标，Windows 安装和卸载程序使用同一份 `src-tauri/icons/icon.ico`。macOS 应用使用 `src-tauri/icons/icon.icns`。单独修改配色不会改写已经生成的图标。发布前请检查图标源文件与生成的原生图标是否一并纳入版本控制。

## 修改名称

在 `src-tauri/tauri.conf.json` 同步修改 `productName` 和主窗口的 `title`。如 `tauri.macos.conf.json` 覆盖了窗口配置，同时更新其中的标题。前端从 `productName` 生成页面标题、侧栏和启动页的应用名。已有应用更名前请先验证 Windows 覆盖安装，保留应用标识、更新地址和签名密钥，以便已安装的版本继续查找配置和验证更新。
