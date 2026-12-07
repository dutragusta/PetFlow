import * as Dialog from '@radix-ui/react-dialog'
import { cva } from 'class-variance-authority'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { X, type LucideIcon } from 'lucide-react'
import { useState, type ComponentProps, type ReactNode } from 'react'

export const cn = (...values: ClassValue[]) => twMerge(clsx(values))
const button = cva('btn', {
  variants: {
    variant: { primary: 'primary', outline: 'outline', ghost: 'ghost', danger: 'danger' },
    size: { icon: 'icon-btn', small: 'small-btn' },
  },
  defaultVariants: { variant: 'outline' },
})
export function Button({
  variant,
  size,
  className,
  ...props
}: ComponentProps<'button'> & {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger'
  size?: 'icon' | 'small'
}) {
  return <button type="button" className={cn(button({ variant, size }), className)} {...props} />
}
export function Modal({
  title,
  onClose,
  children,
  description,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  description?: string
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog">
          <header>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button size="icon" variant="ghost" aria-label="Fechar">
                <X size={21} />
              </Button>
            </Dialog.Close>
          </header>
          <Dialog.Description className={description ? 'dialog-description' : 'sr-only'}>
            {description ?? title}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>
}
export function Empty({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={24} />
      </span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {children}
    </div>
  )
}
export function PageTitle({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  )
}
export function FormAction({
  children,
  submit = 'Salvar',
  onSubmit,
}: {
  children: ReactNode
  submit?: string
  onSubmit: (f: FormData) => Promise<unknown>
}) {
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        setBusy(true)
        try {
          await onSubmit(form)
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
      <Button variant="primary" type="submit" disabled={busy}>
        {busy ? 'Salvando…' : submit}
      </Button>
    </form>
  )
}
export const value = (form: FormData, name: string) => String(form.get(name) ?? '')
export const number = (form: FormData, name: string) => Number(form.get(name))
export const checked = (form: FormData, name: string) => form.get(name) === 'on'
export const toMinutes = (text: string) => {
  const [h, m] = text.split(':').map(Number)
  return h * 60 + m
}
