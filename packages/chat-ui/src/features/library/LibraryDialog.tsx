import { createPortal } from 'react-dom';
import Modal from '../../shared/ui/Modal';
import type { ComponentProps } from 'react';
export default function LibraryDialog(props: ComponentProps<typeof Modal>) {
  return createPortal(<Modal {...props} />, document.body);
}
