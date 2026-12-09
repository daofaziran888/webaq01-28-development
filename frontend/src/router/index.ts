import { ref } from 'vue'

// 轻量路由：工作台只有「概览 + 各模块」两级路径，不需要完整的路由库。
// 用 history API + popstate 同步地址，页面间切换不需要刷新。
export function normalizePath(path: string): string {
  if (path === '/' || path === '') return '/'
  // 审核页有独立的批量办理界面，地址仍归在 /audit 下。
  if (/^\/audit\b/.test(path)) return '/audit'
  return `/${path.replace(/^\//, '')}`
}

const currentPath = ref<string>(
  typeof window === 'undefined' ? '/' : normalizePath(window.location.pathname),
)

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    currentPath.value = normalizePath(window.location.pathname)
  })
}

export function useRoutePath() {
  return currentPath
}

export function navigate(path: string): void {
  const next = normalizePath(path)
  if (next === currentPath.value) return
  if (typeof window !== 'undefined') {
    window.history.pushState({}, '', next)
  }
  currentPath.value = next
}
