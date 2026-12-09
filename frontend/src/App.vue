<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">环境监测记录</h1>
      <nav class="nav-list">
        <a
          v-for="item in navItems"
          :key="item.path"
          :href="item.path"
          class="nav-item"
          :class="{ active: item.path === currentPath }"
          @click.prevent="go(item.path)"
        >{{ item.label }}</a>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记流域监测点位与水质分析数据，管理样品流转与超标报警，生成监测月报。</span>
      </header>
      <component :is="Overview" v-if="currentPath === '/'" />
      <AuditWorkbench v-else-if="currentPath === '/audit'" />
      <component
        :is="WorkbenchView"
        v-else
        :key="currentPath"
        :module-key="currentPath.slice(1)"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, type Component } from 'vue'

// 概览与通用工作台按需加载；首次打开审核页时只取审核视图本身。
const Overview: Component = defineAsyncComponent(() => import('@/views/Overview.vue'))
const WorkbenchView: Component = defineAsyncComponent(() => import('@/views/WorkbenchView.vue'))
import AuditWorkbench from '@/views/AuditWorkbench.vue'
import type { ModuleMeta } from '@/data/types'
import { MODULES } from '@/data/modules'
import { navigate, useRoutePath } from '@/router'

const navItems: { label: string; path: string }[] = [
  { label: '运营概览', path: '/' },
  ...MODULES.map((meta: ModuleMeta) => ({ label: meta.name, path: `/${meta.key}` })),
]

const currentPath = useRoutePath()

function go(path: string) {
  navigate(path)
}

void computed
</script>
