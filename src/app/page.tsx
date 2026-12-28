import { TreeApp } from '@/components/TreeApp';
import { currentRole } from '@/lib/http';
import { listBackups, readSuggestions, readTree } from '@/lib/store';

export default async function Page() {
  const role = await currentRole();
  const isAdmin = role === 'admin';
  const [tree, suggestions, backups] = await Promise.all([
    readTree(),
    isAdmin ? readSuggestions() : [],
    isAdmin ? listBackups() : [],
  ]);
  return <TreeApp tree={tree} role={role} suggestions={suggestions} backups={backups} />;
}
