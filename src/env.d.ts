declare const __APP_VERSION__: string

// 让 style 可以写 CSS 变量，例如 style={{ '--tint': color }}。
declare namespace React {
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined
  }
}
