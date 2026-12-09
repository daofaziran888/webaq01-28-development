/** 环境监测记录：审核演示数据，首次打开播种到本机。 */
import type { EntryRow } from './types'

function row(id: number, status: string, fields: Record<string, string>, flags?: { pending?: boolean; abnormal?: boolean }): EntryRow {
  return {
    id,
    status,
    pending: flags?.pending ?? status !== '已确认',
    abnormal: flags?.abnormal ?? false,
    ...fields,
  }
}

export const MONTHLY_ROWS: EntryRow[] = [
  row(1, '已确认', {
    统计月份: '2026-10',
    流域名称: '北溪流域',
    达标率: '96.2%',
    登记编号: 'BXM-2026-10',
    负责人: '周敏',
    生效版本: 'v1',
    附注: '北溪月报初稿',
  }),
  row(2, '已撤回', {
    统计月份: '2026-09',
    流域名称: '北溪流域',
    达标率: '95.8%',
    登记编号: 'BXM-2026-09',
    负责人: '周敏',
    生效版本: 'v1',
    附注: '月报已撤回',
  }, { pending: false }),
  row(3, '草稿', {
    统计月份: '2026-11',
    流域名称: '南湖流域',
    达标率: '93.5%',
    登记编号: 'NHM-2026-11',
    负责人: '陈立',
    生效版本: 'v1',
    附注: '待核对',
  }),
]

export const LAB_ROWS: EntryRow[] = [
  row(1, '已确认', {
    样本编号: 'LAB-2026-1001',
    检测指标: 'COD、氨氮',
    分析方法: '重铬酸钾法',
    登记编号: 'RX-B42',
    负责人: '陆青',
    生效版本: 'v1',
    附注: '原报告待审核',
  }, { pending: false }),
  row(2, '已确认', {
    样本编号: 'LAB-2026-1002',
    检测指标: '总磷、总氮',
    分析方法: '分光光度法',
    登记编号: 'RX-B43',
    负责人: '范照',
    生效版本: 'v1',
    附注: '待审核',
  }),
  row(3, '已确认', {
    样本编号: 'LAB-2026-1003',
    检测指标: 'pH、溶解氧',
    分析方法: '电极法',
    登记编号: 'RX-B44',
    负责人: '林可',
    生效版本: 'v1',
    附注: '已复核',
  }),
]

export const AUDIT_ROWS: EntryRow[] = [
  {
    id: 1,
    status: '草稿',
    pending: true,
    abnormal: false,
    审核编号: 'AUDIT-0001',
    审核结论: '待审核',
    审核日期: '2026-12-01',
    登记编号: 'AUDIT-0001',
    来源模块: 'lab',
    来源登记号: 'RX-B42',
    来源版本: 'v1',
    来源样本: 'LAB-2026-1001',
    受理结果: '',
    负责人: '审核组',
    生效版本: 'v1.1',
    附注: '分析报告 RX-B42（v1）审核待办',
  },
   {
    id: 2,
    status: '草稿',
    pending: true,
    abnormal: false,
    审核编号: 'AUDIT-0002',
    审核结论: '待审核',
    审核日期: '2026-12-01',
    登记编号: 'AUDIT-0002',
    来源模块: 'monthly',
    来源登记号: 'BXM-2026-10',
    来源版本: 'v1',
    来源样本: '2026-10',
    受理结果: '',
    负责人: '审核组',
    生效版本: 'v1.2',
    附注: '监测月报 BXM-2026-10（北溪 2026-10）审核待办',
  },
  {
    id: 3,
    status: '草稿',
    pending: true,
    abnormal: false,
    审核编号: 'AUDIT-0003',
    审核结论: '待审核',
    审核日期: '2026-12-01',
    登记编号: 'AUDIT-0003',
    来源模块: 'lab',
    来源登记号: 'RX-B43',
    来源版本: 'v1',
    来源样本: 'LAB-2026-1002',
    受理结果: '',
    负责人: '审核组',
    生效版本: 'v1.3',
    附注: '分析报告 RX-B43（v1）审核待办',
  },
]

export const SEED_ROWS: Record<string, EntryRow[]> = {
  monthly: MONTHLY_ROWS,
  lab: LAB_ROWS,
  audit: AUDIT_ROWS,
}
