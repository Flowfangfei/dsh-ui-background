/**
 * 自定义 UI 背景 —— 把一张图片和一组配色覆盖注入 Web GUI 的 index.html。
 *
 * 关键点：`webserver/index-inject` 在每一次 index 渲染时都会重新收集注入表，
 * 所以这里每次都从磁盘现读同目录的 background.css。改完 CSS 只要刷新浏览器
 * 页面就生效，不需要重启 DSH。
 *
 * 挂载方式见 ../README.md。
 */
import { readFileSync } from 'node:fs'

/** 样式表与本文件同目录；每次 index 渲染重新读取，便于即时调参。 */
const CSS_URL = new URL('./background.css', import.meta.url)

/** Cordis 插件名，出现在插件清单里。 */
export const name = 'custom-ui-background'

/**
 * 注册 index 注入监听，把样式表作为一个 `<style>` 行交给 index 渲染器。
 * @param ctx - Cordis 宿主上下文。
 */
export function apply(ctx) {
  ctx.on('webserver/index-inject', (table) => {
    let text
    try {
      text = readFileSync(CSS_URL, 'utf8')
    } catch (error) {
      // 读不到就静默跳过：宁可没有自定义背景，也不要让 index 渲染失败。
      ctx.logger?.warn?.(`custom-ui-background: 无法读取 ${CSS_URL.pathname}: ${String(error)}`)
      return
    }
    text += `
html body [data-conversation-content][data-content-phase='active'] [data-composer-seat][style*="--dsh-seat-pos"]::before {
  background-attachment: scroll, scroll, scroll !important;
  background-position: var(--dsh-seat-pos) !important;
  background-size: var(--dsh-seat-size) !important;
}`
    table.push({ kind: 'style', text })
    table.push({ kind: 'script', placement: 'body', text: `(${alignComposer.toString()})()` })
  })
}

// 变换祖先可能让 fixed 背景退回局部坐标。只替换遮挡层最下面的图片定位。
function alignComposer() {
  const root = document.documentElement
  const selector = '[data-conversation-content][data-content-phase="active"] [data-composer-seat]'
  const wallpaper = new Image()
  wallpaper.onload = () => {
    const seats = new Set()
    function align() {
      const scale = Math.max(innerWidth / wallpaper.naturalWidth, innerHeight / wallpaper.naturalHeight)
      const w = wallpaper.naturalWidth * scale
      const h = wallpaper.naturalHeight * scale
      for (const seat of seats) {
        const box = seat.getBoundingClientRect()
        const x = (innerWidth - w) / 2 - box.left
        const y = (innerHeight - h) / 2 - box.top
        const value = `0 0, 0 0, ${x}px ${y}px`
        const size = `auto, auto, ${w}px ${h}px`
        if (seat.style.getPropertyValue('--dsh-seat-pos') !== value)
          seat.style.setProperty('--dsh-seat-pos', value)
        if (seat.style.getPropertyValue('--dsh-seat-size') !== size)
          seat.style.setProperty('--dsh-seat-size', size)
      }
    }
    const resize = new ResizeObserver(align)
    function sync() {
      for (const seat of seats) {
        if (seat.isConnected && seat.matches(selector)) continue
        resize.unobserve(seat)
        seats.delete(seat)
      }
      for (const seat of document.querySelectorAll(selector)) {
        if (seats.has(seat)) continue
        seats.add(seat)
        resize.observe(seat)
      }
      align()
    }
    let frame
    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync() })
    }
    new MutationObserver(schedule).observe(root, {
      subtree: true, childList: true, attributeFilter: ['data-content-phase'],
    })
    addEventListener('resize', schedule)
    addEventListener('transitionend', schedule, true)
    addEventListener('animationend', schedule, true)
    sync()
  }
  const url = getComputedStyle(root).backgroundImage.match(/^url\("([^"]+)"\)$/)
  if (url && url[1].startsWith('data:image/')) wallpaper.src = url[1]
}
