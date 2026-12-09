import type { ComponentPropsWithoutRef } from 'react'
import './Card.css'

export type CardPadding = 'none' | 'small' | 'medium' | 'large'

export type CardProps = ComponentPropsWithoutRef<'div'> & {
  padding?: CardPadding
}

function Card({
  padding = 'medium',
  className,
  ...props
}: CardProps) {
  const classes = [
    'fp-card',
    `fp-card--padding-${padding}`,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return <div className={classes} {...props} />
}

export default Card
