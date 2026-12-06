import { useCallback, useEffect, useRef } from 'react'
import { input } from './input'

type Options = {
  look: boolean
  onToggleDebug: () => void
}

export function useControls({ look, onToggleDebug }: Options) {
  const lookRef = useRef(look)
  const debugRef = useRef(onToggleDebug)
  const swiped = useRef(false)
  lookRef.current = look
  debugRef.current = onToggleDebug

  useEffect(() => {
    // One record per pointerId, the identifier for that finger.
    // A joystick thumb and a look thumb never share a position.
    const pointers = new Map<number, LookPointer>()
    let lookId = -1

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement) {
        const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
        if (typing) return
        const control = target.closest('[data-ui]')
        const walkingFromFindSelf = control?.getAttribute('data-ui') === 'find-self'
          && /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(event.code)
        if (control && !walkingFromFindSelf) return
      }
      if (event.code === 'Backquote') {
        event.preventDefault()
        debugRef.current()
        return
      }
      if (event.repeat) return
      if (event.code === 'KeyW' || event.code === 'ArrowUp') input.forward = 1
      if (event.code === 'KeyS' || event.code === 'ArrowDown') input.back = 1
      if (event.code === 'KeyA' || event.code === 'ArrowLeft') input.left = 1
      if (event.code === 'KeyD' || event.code === 'ArrowRight') input.right = 1
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault()
    }

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'KeyW' || event.code === 'ArrowUp') input.forward = 0
      if (event.code === 'KeyS' || event.code === 'ArrowDown') input.back = 0
      if (event.code === 'KeyA' || event.code === 'ArrowLeft') input.left = 0
      if (event.code === 'KeyD' || event.code === 'ArrowRight') input.right = 0
    }

    const onBlur = () => {
      input.forward = 0
      input.back = 0
      input.left = 0
      input.right = 0
      input.lookX = 0
      input.lookY = 0
      pointers.clear()
      lookId = -1
    }

    const draggingLook = () => lookId !== -1 && pointers.get(lookId)?.drag === true

    const onPointerDown = (event: PointerEvent) => {
      if (!lookRef.current) return
      const target = event.target as HTMLElement | null
      // UI gestures belong to the control where they started.
      if (target?.closest?.('[data-ui]')) return
      if (pointers.has(event.pointerId)) return
      if (pointers.size === 0) swiped.current = false
      else swiped.current = true
      const touch = event.pointerType === 'touch'
      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        originX: event.clientX,
        originY: event.clientY,
        pointerType: event.pointerType,
        drag: !touch,
        capture: target,
      })
      // A mouse contact is a drag immediately. A touch is only a tap until it
      // moves, so it must not take the camera away from the other thumb.
      if (!touch) {
        if (!draggingLook()) lookId = event.pointerId
        target?.setPointerCapture?.(event.pointerId)
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!lookRef.current) return
      const pointer = pointers.get(event.pointerId)
      if (!pointer) return
      const dx = event.clientX - pointer.x
      const dy = event.clientY - pointer.y
      const travel = Math.hypot(event.clientX - pointer.originX, event.clientY - pointer.originY)
      if (travel >= TAP_SLOP) swiped.current = true
      if (pointer.pointerType === 'touch' && !pointer.drag) {
        if (travel < TAP_SLOP) return
        pointer.drag = true
        pointer.capture?.setPointerCapture?.(event.pointerId)
      }
      pointer.x = event.clientX
      pointer.y = event.clientY
      if (!pointer.drag) return
      // Claim look only when nobody else is already dragging. The delta is this
      // contact's own travel, never the gap between two thumbs.
      if (!draggingLook()) lookId = event.pointerId
      if (event.pointerId !== lookId) return
      const sens = pointer.pointerType === 'touch' ? 0.0051 : 0.00315
      const yaw = pointer.pointerType === 'touch' ? -dx : dx
      input.lookX += yaw * sens
      input.lookY += dy * sens
    }

    const endLook = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return
      pointers.delete(event.pointerId)
      if (event.pointerId !== lookId) return
      // Continue with a thumb that is already dragging, from that thumb's position.
      let next = -1
      for (const [id, pointer] of pointers) {
        if (pointer.drag) next = id
      }
      lookId = next
    }

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable) return
      input.forward = 0
      input.back = 0
      input.left = 0
      input.right = 0
      input.lookX = 0
      input.lookY = 0
    }

    const blockTouchMove = (event: TouchEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-ui]')) return
      if (event.touches.length > 0) event.preventDefault()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('focusin', onFocusIn)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', endLook)
    window.addEventListener('pointercancel', endLook)
    window.addEventListener('contextmenu', prevent)
    document.body.addEventListener('touchmove', blockTouchMove, { passive: false })

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', endLook)
      window.removeEventListener('pointercancel', endLook)
      window.removeEventListener('contextmenu', prevent)
      document.body.removeEventListener('touchmove', blockTouchMove)
      onBlur()
    }
  }, [])

  return useCallback(() => lookRef.current && !swiped.current, [])
}

function prevent(event: Event) {
  event.preventDefault()
}

/** Finger travel below this is still a tap. Past it, the whole swipe counts. */
const TAP_SLOP = 8

type LookPointer = {
  x: number
  y: number
  originX: number
  originY: number
  pointerType: string
  drag: boolean
  capture: HTMLElement | null
}
