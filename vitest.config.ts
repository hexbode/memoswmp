import { defineConfig } from 'vitest/config'
import path from 'path'

/**
 * 单元测试只覆盖纯函数（保修计算、周期推算、搜索匹配、导入校验），
 * 不依赖小程序运行时，因此使用 node 环境即可。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    reporters: 'default'
  }
})
