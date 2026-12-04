import * as DialogPrimitive from '@radix-ui/react-dialog';
import type { ComponentProps, HTMLAttributes } from 'react';
export const Dialog = DialogPrimitive.Root;
export function DialogContent({ className = '', children, ...props }: ComponentProps<typeof DialogPrimitive.Content>) { return <DialogPrimitive.Portal><DialogPrimitive.Overlay className="ui-overlay" /><DialogPrimitive.Content className={`ui-dialog ${className}`} {...props}>{children}<DialogPrimitive.Close className="ui-close" aria-label="Close">×</DialogPrimitive.Close></DialogPrimitive.Content></DialogPrimitive.Portal>; }
export function DialogHeader({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) { return <div className={`ui-dialog-header ${className}`} {...props} />; }
export function DialogFooter({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) { return <div className={`ui-dialog-footer ${className}`} {...props} />; }
export function DialogTitle({ className = '', ...props }: ComponentProps<typeof DialogPrimitive.Title>) { return <DialogPrimitive.Title className={`ui-dialog-title ${className}`} {...props} />; }
export function DialogDescription({ className = '', ...props }: ComponentProps<typeof DialogPrimitive.Description>) { return <DialogPrimitive.Description className={`ui-dialog-description ${className}`} {...props} />; }
