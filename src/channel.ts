/** 测试版和正式版来自同一份代码，用构建模式区分；数据库也分开。 */
export type Channel = 'test' | 'production'

export const channel: Channel = import.meta.env.MODE === 'production' ? 'production' : 'test'
