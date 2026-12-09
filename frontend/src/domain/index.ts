// 各模块的领域逻辑按需加载，避免页面初始化就把 18 个模块全部送进浏览器。
const DOMAINS = import.meta.glob('/src/domain/*.ts') as Record<
  string,
  () => Promise<Record<string, unknown>>
>

export function domainFor(key: string): Promise<Record<string, unknown>> {
  const loader = DOMAINS[`/src/domain/${key}.ts`]
  if (!loader) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return loader()
}
