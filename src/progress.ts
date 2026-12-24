// The reader reports the active step. Only the bridge can confirm completion.
export const stages = ['请求', '首页', '详情', '报价表', '库存', '完成'] as const
export type Stage = (typeof stages)[number]
