import { useEffect, useState } from 'react'
import { todayInMalaysia } from '../domain/date'

/** 今天的日期。App 可能几天都不重新载入，所以过了午夜或切回来时要跟着变。 */
export function useToday(): string {
  const [today, setToday] = useState(() => todayInMalaysia())
  useEffect(() => {
    const check = () => setToday(todayInMalaysia())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}
