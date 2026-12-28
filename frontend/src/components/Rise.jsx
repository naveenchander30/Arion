import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'

/** A headline whose words rise into place the first time it comes into view. */
export default function Rise({ as: Tag = 'h2', children, className, ...props }) {
  const ref = useRef(null)
  const [risen, setRisen] = useState(() => typeof IntersectionObserver !== 'function')

  useEffect(() => {
    if (risen) return undefined
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setRisen(true), { threshold: 0.2 })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [risen])

  return (
    <Tag ref={ref} className={cn('display', risen && 'risen', className)} {...props}>
      {children.split(' ').map((word, index) => (
        <span key={index}>
          {index > 0 && ' '}
          <span className="rise" style={{ '--i': index }}>
            <span>{word}</span>
          </span>
        </span>
      ))}
    </Tag>
  )
}
