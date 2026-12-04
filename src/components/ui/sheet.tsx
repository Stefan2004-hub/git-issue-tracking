import * as DialogPrimitive from '@radix-ui/react-dialog';
import type { ComponentProps, HTMLAttributes } from 'react';
export const Sheet = DialogPrimitive.Root;
export function SheetContent({ className = '', children, ...props }: ComponentProps<typeof DialogPrimitive.Content>) { return <DialogPrimitive.Portal><DialogPrimitive.Overlay className="ui-overlay" /><DialogPrimitive.Content className={`ui-sheet ${className}`} {...props}>{children}<DialogPrimitive.Close className="ui-close" aria-label="Close">×</DialogPrimitive.Close></DialogPrimitive.Content></DialogPrimitive.Portal>; }
export function SheetHeader({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) { return <div className={`ui-dialog-header ${className}`} {...props} />; }
export function SheetTitle({ className = '', ...props }: ComponentProps<typeof DialogPrimitive.Title>) { return <DialogPrimitive.Title className={`ui-dialog-title ${className}`} {...props} />; }
export function SheetDescription({ className = '', ...props }: ComponentProps<typeof DialogPrimitive.Description>) { return <DialogPrimitive.Description className={className} {...props} />; }
