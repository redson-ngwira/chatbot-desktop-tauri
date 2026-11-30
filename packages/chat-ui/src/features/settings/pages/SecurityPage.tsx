import SignInMethods from '../../auth/SignInMethods';
import { useState } from 'react';
import PasswordForm from '../components/PasswordForm';
import SessionsList from '../components/SessionsList';
export default function SecurityPage() {
  const [revision, setRevision] = useState(0);
  return (
    <>
      <SignInMethods key={revision} />
      <PasswordForm onChanged={() => setRevision((value) => value + 1)} />
      <SessionsList revision={revision} />
    </>
  );
}
