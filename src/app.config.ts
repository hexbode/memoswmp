/**
 * 小程序全局配置
 * - tabBar 三个入口：首页 / 物品 / 我的
 * - 首页使用自定义导航，其余页面使用系统导航
 */
export default defineAppConfig({
  pages: [
    'pages/home/index',
    'pages/items/index',
    'pages/settings/index',
    'pages/item-detail/index',
    'pages/item-edit/index',
    'pages/reminders/index',
    'pages/search/index',
    'pages/record-edit/index',
    'pages/manual-library/index'
  ],
  window: {
    backgroundTextStyle: 'dark',
    navigationBarBackgroundColor: '#F4F6F2',
    navigationBarTitleText: '生活管家',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F4F6F2'
  },
  tabBar: {
    color: '#8B958E',
    selectedColor: '#2F7D62',
    backgroundColor: '#FFFFFF',
    borderStyle: 'white',
    list: [
      {
        pagePath: 'pages/home/index',
        text: '首页',
        iconPath: 'assets/tab/home.png',
        selectedIconPath: 'assets/tab/home-active.png'
      },
      {
        pagePath: 'pages/items/index',
        text: '物品',
        iconPath: 'assets/tab/items.png',
        selectedIconPath: 'assets/tab/items-active.png'
      },
      {
        pagePath: 'pages/settings/index',
        text: '我的',
        iconPath: 'assets/tab/mine.png',
        selectedIconPath: 'assets/tab/mine-active.png'
      }
    ]
  },
  lazyCodeLoading: 'requiredComponents'
})
