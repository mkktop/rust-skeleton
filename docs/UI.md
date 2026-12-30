# 界面布局与通用组件

页面放在 `frontend/src/features/<功能名>/`，在 [pages.ts](../frontend/src/app/pages.ts) 中注册。应用框架负责品牌、页面标题、导航、主题、更新提示和内容滚动。页面只需要提供业务内容。第一项是启动页，列表为空时显示概览或任务中心。

## 添加一个可筛选的表格

例如将下列页面保存为 `frontend/src/features/projects/ProjectList.vue`。在 `pages.ts` 中引入 `import ProjectList from '../features/projects/ProjectList.vue'`，然后向 `pages` 添加 `{ title: '项目', component: ProjectList, icon: 'M3 5h7l2 3h9v12H3z' }`。

```vue
<script setup lang="ts">
import { computed, ref } from 'vue'
import UiField from '../../shared/ui/UiField.vue'
import UiTable from '../../shared/ui/UiTable.vue'

const query = ref('')
const projects = ref([{ id: 1, name: '工具箱' }, { id: 2, name: '记事本' }])
const matches = computed(() => projects.value.filter(p => p.name.includes(query.value.trim())))
</script>

<template>
  <section class="panel">
    <div class="panel-heading">
      <UiField v-model="query" search label="搜索项目" placeholder="输入项目名称" />
    </div>
    <UiTable label="项目列表" :columns="['项目名称', '编号']" :rows="matches"
      :row-key="p => p.id" :reset-key="query" :page-size="8" empty="没有匹配的项目">
      <template #default="{ row }">
        <td>{{ row.name }}</td><td>{{ row.id }}</td>
      </template>
    </UiTable>
  </section>
</template>
```

## 组件接口

所有组件位于 [shared/ui](../frontend/src/shared/ui/)，直接按需导入。组件不调用 Tauri 命令，界面状态由调用方管理。

| 组件 | 使用方式 | 参考页面 |
| --- | --- | --- |
| `UiTable` | 传入列名和完整数组，默认插槽接收 `row` 和原数组索引 `index`。本地分页默认每页 8 行，`resetKey` 改变时回到首页，定时刷新保持当前页 | [文件工作台](../frontend/src/features/desktop/FileTasks.vue) |
| `UiField` | `v-model` 绑定字符串，`label` 提供易读名称，`search` 切换为搜索框，`error` 显示校验信息 | [运行日志](../frontend/src/features/desktop/Logs.vue) |
| `UiSwitch` | 使用布尔值 `v-model`。保存到磁盘时可分别绑定 `:model-value` 与 `@update:model-value`，等待后端成功后再更新界面 | [桌面行为](../frontend/src/features/desktop/DesktopOptions.vue) |
| `UiState` | 传入 `loading`、`error` 和 `empty`。表格已内置此组件，可用表格的 `fallback` 插槽提供重试操作 | [表格](../frontend/src/shared/ui/UiTable.vue) |
| `ConfirmDialog` | 传入标题 `title`、确认按钮文字 `confirm` 和正文插槽。删除等无法恢复的操作加上 `danger`，确认按钮显示为红色。调用模板引用的 `open()`，仅在 `@confirm` 事件中执行操作。Esc 取消 | [设置](../frontend/src/features/settings/SettingsPage.vue) |
| `UiMenu` | 传入 `label` 和 `{ id, label }[]`。右键或点击省略号打开，方向键切换，回车触发 `@select` 并返回选项 ID | [运行日志](../frontend/src/features/desktop/Logs.vue) |
| `ToastHost` | 框架已挂载一次。从 `toast.ts` 导入 `toast('已保存')`、`toast('保存失败', true)` 或 `copyText(text, '已复制')` | [复制与提示](../frontend/src/shared/ui/toast.ts) |
| `UiIcon` | 用 `name` 选择本地图标，默认继承文字颜色。纯图标按钮同时提供 `aria-label` 和 `title` | [应用框架](../frontend/src/app/App.vue) |

## 布局规则

- [设置页](../frontend/src/features/settings/SettingsPage.vue) 按用途提供 `general`（常规）、`data`（数据与服务）、`support`（更新与诊断）三个插槽。更新组件在切换分组时保持挂载，以便执行启动检查。
- 筛选表格时将所有筛选条件合并为 `resetKey`。翻页或更改筛选条件后，表格滚回顶部。
- 界面采用 macOS 风格：侧栏和工具栏浮在内容之上，内容放在白色（深色模式为深灰）卡片里。灰色负责结构，主题色只用于选中项、链接和主要操作，每个区域只放一个 `.primary` 按钮。
- 使用 [style.css](../frontend/src/app/style.css) 中的 `.panel`、`.panel-heading`、`.primary`、`.outline`、`.danger` 和 `.icon-button` 保持控件一致。不加类名的按钮是主题色文字按钮。表单区放进 `.tool`，带标题的输入项使用 `.labelled`，输入框、下拉框和按钮会保持相同高度。
- 设置类内容使用分组：外层 `.group`，标题放在 `.group-title`，卡片写成 `class="panel rows"`，每行用 `.row` 左放名称、右放控件，补充说明写在卡片下方的 `<p>` 里。二选一或多选一使用 `.segmented`，用 `aria-pressed` 标记当前项。
- 圆角统一取自 `--radius`、`--pill`（按钮）和 `--control`（输入框），会跟随用户的圆角设置。彩色图标块使用 `svg.tile`，用 `--tone` 指定 `--blue`、`--green`、`--orange`、`--red` 或 `--grey`。
- 状态统一使用 `.badge`，再加上 `running`、`paused`、`done`、`failed`、`connected`、`waiting` 等状态类名。颜色之外始终保留文字。颜色优先使用 `--surface`、`--ink`、`--muted`、`--accent`、`--line` 等主题变量。
- 侧栏在窗口宽度不超过 760 像素时自动收为图标。恢复较大尺寸后沿用用户的折叠偏好。为长文本设置换行策略，在 520 × 480 的最小窗口下检查操作区。
- 页面切换时会保留已注册页面的草稿。长时间运行的任务应由 Rust 管理，页面重新显示时读取当前状态。
- 操作完成可用短暂提示。需要用户处理的错误应留在相关控件或面板附近，并提供下一步操作。

## 导航与外观

`app/navigation.ts` 根据模块清单组装页面。Vue Router 使用 hash 路由，支持后退和前进。按 `Ctrl+K` 打开命令面板，输入页面名称，使用方向键选择，回车打开，Esc 取消。单页布局隐藏导航栏，标题栏保留搜索入口。页面实例由 KeepAlive 缓存，重启后不恢复草稿。

任务中心和文件工作台使用同一个 Pinia store。主窗口统一监听任务事件，下载通过独立通道更新对应行。任务列表按状态或名称筛选，每页显示 6 项。没有总大小时，只有正在传输的条目显示不定进度。下载管理、串口、WebSocket、缓存和 SQLite 都有独立页面。

模板的创建向导支持通用工具、下载器、串口调试和设备管理四种预设。保存预设会覆盖本机上次保存的一份预设。只保留模块、示例开关、配色、启动页开关和显示选项。名称、目录、图标路径、更新地址和口令均不会写入预设。

可在模板仓库用命令行设置相同的初始值。

```powershell
npm run create -- --name desk-notes --modules downloads,cache --home downloads --layout top --density compact --radius 10 --titlebar custom --effect mica
```

| 参数 | 可选值 | 默认值 |
| --- | --- | --- |
| `--layout` | `sidebar`、`top`、`single` | `sidebar` |
| `--density` | `compact`、`normal`、`spacious` | `normal` |
| `--radius` | 0 至 24 的整数 | 13 |
| `--home` | `auto`、`home`、`settings`、`files`、`logs`、`downloads`、`serial`、`websocket`、`cache`、`sqlite` | `auto` |
| `--titlebar` | `native`、`custom` | `native` |
| `--effect` | `none`、`mica`、`acrylic` | `none` |

初始值位于 `frontend/display.json`。首页未启用或选用 `auto` 时会打开列表首项。生成器还会将材质写入 `src-tauri/tauri.conf.json` 的主窗口配置。Mica 需要 Windows 11，实际显示效果受系统设置影响。自定义标题栏在正常界面加载后才会接管窗口，恢复界面沿用系统标题栏。

设置中的配色、布局和命令面板快捷键单独保存在当前应用的本机 WebView 存储，不参与设置备份。命令面板支持录制 Ctrl + Shift + 字母组合，始终保留 Ctrl + K。全局唤起仍由桌面模块管理。

## 更多组件

- `CommandPalette` 接受 `items` 和 `shortcut`，通过 `select` 返回页面或动作 ID。可调用 `open()`。
- `DisplayOptions` 通过三个命名的 v-model 复用布局、密度和圆角。接入方式见设置中的 `Appearance.vue`。
- `UiDataTable` 直接放在 `.panel` 中，表格会铺满面板宽度。它面向首列为唯一键的字符串数组，支持搜索、排序、分页、全选筛选结果和批量操作。调用方负责处理 `remove` 事件和删除确认。批量删除逐条执行，遇错停止，已经删除的记录无法恢复。
- `UiShortcut` 录入应用内快捷键，`UiCode` 显示带行号的纯文本，`UiTerminal` 用虚拟列表显示接收区并支持跟随最新输出，高度随窗口变化，`hint` 是没有内容时的说明，默认插槽放工具栏按钮。
- `UiSplitPane` 的 `first` 和 `second` 插槽用于双栏内容，可拖动分隔条或用方向键调宽，双击平分，窄窗口自动堆叠。
