<script setup lang="ts" generic="T extends string">
import { nextTick, ref, useId } from 'vue'
import UiIcon from './UiIcon.vue'

defineProps<{ label: string; items: { id: T; label: string }[] }>()
const emit = defineEmits<{ select: [id: T] }>()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const id = useId()
const opened = ref(false)

function focusItem(index: number) {
  const buttons = menu.value?.querySelectorAll('button')
  if (buttons?.length) buttons[(index + buttons.length) % buttons.length].focus({ preventScroll: true })
}

async function open(event?: MouseEvent) {
  const list = menu.value
  const button = trigger.value
  if (!list || !button) return
  if (!event && list.matches(':popover-open')) return list.hidePopover()
  const rect = button.getBoundingClientRect()
  list.showPopover()
  await nextTick()
  const x = event?.clientX ?? rect.right - list.offsetWidth
  const y = event?.clientY ?? rect.bottom + 4
  list.style.left = Math.max(6, Math.min(x, innerWidth - list.offsetWidth - 6)) + 'px'
  list.style.top = Math.max(6, Math.min(y, innerHeight - list.offsetHeight - 6)) + 'px'
  focusItem(0)
}

function close() {
  menu.value?.hidePopover()
  trigger.value?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="menu-wrap" @contextmenu.prevent="open($event)">
    <slot />
    <button ref="trigger" type="button" class="icon-button" aria-haspopup="menu" :aria-expanded="opened"
      :popovertarget="id" :aria-controls="id" :aria-label="label" :title="label" @click.prevent="open()" @keydown.down.prevent="open()">
      <UiIcon name="more" />
    </button>
    <div :id="id" ref="menu" popover="auto" role="menu" :aria-label="label"
      @toggle="opened = menu?.matches(':popover-open') ?? false"
      @keydown.esc.prevent="close" @keydown.tab="menu?.hidePopover()">
      <button v-for="(item, index) in items" :key="item.id" type="button" role="menuitem" tabindex="-1"
        @keydown.up.prevent="focusItem(index - 1)" @keydown.down.prevent="focusItem(index + 1)"
        @keydown.home.prevent="focusItem(0)" @keydown.end.prevent="focusItem(items.length - 1)"
        @click="close(); emit('select', item.id)">{{ item.label }}</button>
    </div>
  </div>
</template>

<style scoped>
.menu-wrap { display: flex; align-items: center; gap: 10px; }
.menu-wrap > button { margin-left: auto; }
[popover] { position: fixed; margin: 0; inset: auto; min-width: 144px; padding: 5px; border: 1px solid var(--line); background: var(--surface); box-shadow: 0 6px 26px #0e163326; border-radius: 10px; }
[role=menuitem] { width: 100%; display: flex; justify-content: start; color: var(--ink); }
[role=menuitem]:focus { outline: 0; color: var(--accent); background: var(--hover); }
</style>
