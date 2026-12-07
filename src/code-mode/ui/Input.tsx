import { forwardRef, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  inputSize?: 'sm' | 'default';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ inputSize = 'default', className = '', ...rest }, ref) => (
    <input
      ref={ref}
      className={`cm-input cm-input--${inputSize} ${className}`.trim()}
      {...rest}
    />
  ),
);
Input.displayName = 'Input';
