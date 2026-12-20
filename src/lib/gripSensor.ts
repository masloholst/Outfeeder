import { PointerSensor } from '@dnd-kit/core'

/** Starts dragging without a hold, but only from an element marked with `data-grip`. */
export class GripSensor extends PointerSensor {
  static activators: typeof PointerSensor.activators = [{
    eventName: 'onPointerDown',
    handler: (event, options) => {
      const target = event.nativeEvent.target
      if (!(target instanceof Element) || !target.closest('[data-grip]')) return false
      return PointerSensor.activators[0].handler(event, options)
    },
  }]
}
