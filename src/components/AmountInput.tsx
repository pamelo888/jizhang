import { useLayoutEffect, useRef, type ComponentProps, type SyntheticEvent } from 'react'
import { pushNumber } from '../domain/keypad'

/** 金额输入框，数字从右往左推。所有填金额的地方都用它。 */
export function AmountInput({ push = pushNumber, onText, ...props }: Omit<ComponentProps<'input'>, 'onChange'> & {
  /** 刚改过的文字 → 输入框该显示什么。 */
  push?: (typed: string) => string
  onText: (text: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  // 算式太长时，用数字键盘按的也要看得到最右边。
  useLayoutEffect(() => { ref.current!.scrollLeft = ref.current!.scrollWidth }, [props.value])
  /** 光标固定在最右边；全选时不动，方便一次改掉。 */
  const keepCaretLast = ({ currentTarget: input }: SyntheticEvent<HTMLInputElement>) => {
    const end = input.value.length
    if (input.selectionStart === input.selectionEnd && input.selectionEnd !== end) input.setSelectionRange(end, end)
  }
  return (
    <input inputMode="decimal" autoComplete="off" placeholder="0.00" {...props} ref={ref}
      onSelect={keepCaretLast} onChange={(event) => onText(push(event.target.value))} />
  )
}
