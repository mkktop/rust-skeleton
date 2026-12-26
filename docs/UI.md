# 界面布局与通用组件

页面放在 `frontend/src/features/<功能名>/`，在 [pages.ts](../frontend/src/app/pages.ts) 中注册。应用框架负责品牌、页面标题、导航、主题、更新提示和内容滚动。页面只需要提供业务内容。第一项是启动页，列表为空时显示设置。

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
| `ConfirmDialog` | 传入标题 `title`、确认按钮文字 `confirm` 和正文插槽。调用模板引用的 `open()`，仅在 `@confirm` 事件中执行操作。Esc 取消 | [设置](../frontend/src/features/settings/SettingsPage.vue) |
| `UiMenu` | 传入 `label` 和 `{ id, label }[]`。右键或点击省略号打开，方向键切换，回车触发 `@select` 并返回选项 ID | [运行日志](../frontend/src/features/desktop/Logs.vue) |
| `ToastHost` | 框架已挂载一次。从 `toast.ts` 导入 `toast('已保存')`、`toast('保存失败', true)` 或 `copyText(text, '已复制')` | [复制与提示](../frontend/src/shared/ui/toast.ts) |
| `UiIcon` | 用 `name` 选择本地图标，默认继承文字颜色。纯图标按钮同时提供 `aria-label` 和 `title` | [应用框架](../frontend/src/app/App.vue) |

## 布局规则

- [设置页](../frontend/src/features/settings/SettingsPage.vue) 按用途提供 `general`（常规）、`data`（数据与服务）、`support`（更新与诊断）三个插槽。更新组件在切换分组时保持挂载，以便执行启动检查。
- 筛选表格时将所有筛选条件合并为 `resetKey`。翻页或更改筛选条件后，表格滚回顶部。
- 使用 [style.css](../frontend/src/app/style.css) 中的 `.panel`、`.panel-heading`、`.primary`、`.outline` 和 `.icon-button` 保持控件一致。颜色优先使用 `--surface`、`--ink`、`--muted`、`--accent`、`--line` 等主题变量。
- 侧栏在窗口宽度不超过 760 像素时自动收为图标。恢复较大尺寸后沿用用户的折叠偏好。为长文本设置换行策略，在 520 × 480 的最小窗口下检查操作区。
- 页面切换时会保留已注册页面的草稿。长时间运行的任务应由 Rust 管理，页面重新显示时读取当前状态。
- 操作完成可用短暂提示。需要用户处理的错误应留在相关控件或面板附近，并提供下一步操作。
