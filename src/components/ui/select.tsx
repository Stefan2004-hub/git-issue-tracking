import * as SelectPrimitive from '@radix-ui/react-select';
import type { ComponentProps } from 'react';
export const Select = SelectPrimitive.Root;
export function SelectTrigger({ className = '', ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) { return <SelectPrimitive.Trigger className={`ui-select-trigger ${className}`} {...props} />; }
export const SelectValue = SelectPrimitive.Value;
export function SelectContent({ className = '', ...props }: ComponentProps<typeof SelectPrimitive.Content>) { return <SelectPrimitive.Portal><SelectPrimitive.Content position="popper" className={`ui-select-content ${className}`} {...props}><SelectPrimitive.Viewport>{props.children}</SelectPrimitive.Viewport></SelectPrimitive.Content></SelectPrimitive.Portal>; }
export function SelectItem({ className = '', children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) { return <SelectPrimitive.Item className={`ui-select-item ${className}`} {...props}><SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText></SelectPrimitive.Item>; }
