import BrandMark from '../brand/BrandMark';
export default function Mark({ small = false }: { small?: boolean }) {
  return <BrandMark size={small ? 24 : 36} className={`chat-mark ${small ? 'mark-small' : ''}`} />;
}
