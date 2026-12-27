<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDownAZ, ArrowUpAZ } from '@lucide/vue'
import UiField from './UiField.vue'
import UiTable from './UiTable.vue'
import { t, tr } from '../i18n'

const props = defineProps<{ label: string; rows: string[][]; columns: string[]; busy: boolean }>()
const emit = defineEmits<{ remove: [keys: string[]] }>()
const selected = ref<string[]>([])
const query = ref('')
const order = ref(0)
const matches = computed(() => {
  const term = query.value.trim().toLowerCase()
  const data = props.rows.filter(row => row.some(field => field.toLowerCase().includes(term)))
  return order.value ? data.sort((a,b) => order.value * a[0].localeCompare(b[0], undefined, { numeric:true })) : data
})
watch(matches, rows => {
  const keys = new Set(rows.map(row => row[0]))
  selected.value = selected.value.filter(key => keys.has(key))
})
</script>
<template>
  <div class="tools-row">
    <UiField v-model="query" search :label="tr('搜索记录','Search records')" :placeholder="tr('搜索键或值','Search keys or values')"/>
    <button class="outline" :aria-pressed="!!order" @click="order = order === 1 ? -1 : order === -1 ? 0 : 1">
      <component :is="order === -1 ? ArrowDownAZ : ArrowUpAZ"/>{{ tr('按键排序','Sort by key') }}
    </button>
    <button v-if="matches.length" @click="selected = selected.length === matches.length ? [] : matches.map(row => row[0])">
      {{ selected.length === matches.length ? tr('取消全选','Deselect all') : tr('全选结果','Select all results') }}
    </button>
    <button v-if="selected.length" :disabled="busy" @click="emit('remove', [...selected])">{{ t('删除') }} ({{ selected.length }})</button>
  </div>
  <UiTable :label="label" :rows="matches" :columns="[...columns,tr('操作','Actions')]" :row-key="r => r[0]"
    :reset-key="order + query" :loading="busy && !rows.length" :empty="t('没有可显示的记录')">
    <template #default="{ row }">
      <td v-for="(field,index) of row" :key="index"><input v-if="index === 0" v-model="selected" type="checkbox"
        :aria-label="tr('选择 ','Select ') + field" :value="field"> {{ field }}</td>
      <td><slot :row="row"/><button :disabled="busy" @click="emit('remove', [row[0]])">{{ t('删除') }}</button></td>
    </template>
  </UiTable>
</template>
<style scoped>
td { overflow-wrap:anywhere; white-space:pre-wrap }
td:last-child { width:130px }
td:first-child { width:27% }
</style>
