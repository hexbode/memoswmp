/**
 * 云存储临时链接 Hook
 * 小程序 <Image> 不能直接使用 fileID，需要先换取临时 URL
 */
import { useEffect, useMemo, useState } from 'react'
import { getTempFileUrls } from '@/services/cloud'

export function useTempUrls(fileIDs: Array<string | undefined>): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = useMemo(
    () => fileIDs.filter((fileID): fileID is string => Boolean(fileID)).join('|'),
    [fileIDs]
  )

  useEffect(() => {
    const list = key ? key.split('|') : []
    if (!list.length) {
      setUrls({})
      return
    }
    let active = true
    getTempFileUrls(list).then((map) => {
      if (active) setUrls((prev) => ({ ...prev, ...map }))
    })
    return () => {
      active = false
    }
  }, [key])

  return urls
}
