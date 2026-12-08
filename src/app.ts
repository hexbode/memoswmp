import { PropsWithChildren } from 'react'
import { useLaunch } from '@tarojs/taro'
import { useAppStore } from '@/store/useAppStore'

// Taroify 按需样式：只引入实际使用的组件，控制包体积
import '@taroify/core/button/style'
import '@taroify/core/switch/style'

import './app.scss'

/**
 * 应用入口
 * useLaunch 中启动全局数据初始化：先读缓存，再同步云端
 */
function App({ children }: PropsWithChildren) {
  useLaunch(() => {
    void useAppStore.getState().bootstrap()
  })

  // children 即将渲染的页面
  return children
}

export default App
