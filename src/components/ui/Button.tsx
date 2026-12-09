import type { ComponentPropsWithoutRef } from 'react'
import './Button.css'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'small' | 'medium' | 'large'

export type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
}

function Button({
  variant = 'primary',
  size = 'medium',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  const classes = [
    'fp-button',
    `fp-button--${variant}`,
    `fp-button--${size}`,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return <button className={classes} type={type} {...props} />
}

export default Button
