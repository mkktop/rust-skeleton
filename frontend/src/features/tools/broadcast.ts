import { onUnmounted, watch } from 'vue'
import { useThrottleFn } from '@vueuse/core'
import { locale } from '../../shared/i18n'
import type { useTasks } from './center'
import config from '../../../../src-tauri/tauri.conf.json'

export const channelName = config.identifier + '.tasks'
export function useTaskBroadcast(store: ReturnType<typeof useTasks>) {
  if (!__MULTI_WINDOW__) return
  const channel = new BroadcastChannel(channelName)
  let subscribed = false
  const publish = useThrottleFn(() => {
    if (subscribed) channel.postMessage({ locale: locale.value, rows: store.rows.map(({ name, size, processed, status }) =>
      ({ name, size, processed, status })) })
  }, 120, true)
  channel.onmessage = ({ data }) => {
    subscribed = data === 'ready'
    if (subscribed) void publish()
  }
  watch([() => store.rows, locale], publish)
  onUnmounted(() => { subscribed = false; channel.close() })
}
