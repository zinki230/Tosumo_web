import prisma from '@shared/database/prisma';
import reference from './cameroon.json';

export async function getCameroonLocalities() {
  try {
    const rows = await prisma.locality.findMany({ orderBy: { nameLocal: 'asc' } });
    if (rows.length) {
      const map = (level: string) => rows.filter((row) => row.level === level).map((row) => ({
        id: row.id,
        name_local: row.nameLocal,
        name_en: row.nameEn,
        parent_id: row.parentId,
      }));
      return { data: { region: map('region'), division: map('division'), subdivision: map('subdivision') }, meta: reference.meta };
    }
  } catch {
    // Keep registration functional while a local development database is not migrated.
  }
  return { data: reference.data, meta: reference.meta };
}
