<script setup lang="ts">
import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { t } from '../../shared/i18n'
import UiIcon from '../../shared/ui/UiIcon.vue'
import { toast } from '../../shared/ui/toast'

const busy = ref(false)
const failed = ref(false)

async function save() {
  busy.value = true
  failed.value = false
  try {
    if (await invoke<boolean>('export_diagnostics')) toast(t('诊断报告已保存'))
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel diagnostics">
    <div class="panel-heading">
      <h2><UiIcon name="logs" />{{ t('运行诊断') }}</h2>
      <button class="outline" :disabled="busy" @click="save"><UiIcon name="tray" />{{ t('导出诊断报告') }}</button>
    </div>
    <p>{{ t('本地 JSON 报告包含版本、系统类型、启动耗时和最近的异常类别，不含原始日志、路径或输入内容。') }}</p>
    <p v-if="failed" role="alert">{{ t('无法导出报告，请选择新的 JSON 文件并检查目录权限。') }}</p>
  </section>
</template>

<style scoped>
.diagnostics { padding-bottom: 16px; }
p { font-size: 13px; padding: 0 var(--inset); line-height: 1.7; }
p:not([role=alert]) { color: var(--muted); }
</style>
