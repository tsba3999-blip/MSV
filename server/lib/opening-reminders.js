'use strict';
const {tx}=require('./db');
async function sweep(){
  return tx(async q=>{
    const result=await q(`
      WITH candidates AS (
        SELECT c.id,c.title,u.id AS recipient,d.kind,d.deadline
        FROM opening_register c
        JOIN users u ON u.id=COALESCE(c.assignee_id,c.owner_id) AND u.is_active AND u.role IN ('admin','moderator','staff')
        CROSS JOIN LATERAL (VALUES
          ('due', CASE WHEN c.status NOT IN ('done','na') THEN c.due_on END),
          ('renew', CASE WHEN c.status <> 'na' THEN c.renew_on END),
          ('valid', CASE WHEN c.kind='document' AND c.status <> 'na' THEN NULLIF(c.details->>'validUntil','')::date END)
        ) AS d(kind,deadline)
        WHERE d.deadline<=current_date+7
      ), sent AS (
        INSERT INTO opening_register_reminders(card_id,user_id,kind,deadline)
        SELECT id,recipient,kind,deadline FROM candidates ON CONFLICT DO NOTHING
        RETURNING *
      )
      INSERT INTO notices(user_id,kind,text)
      SELECT s.user_id,'info','Открытие и эксплуатация объекта. «'||c.title||'» · '||
        CASE s.kind WHEN 'renew' THEN 'пересмотр или продление' WHEN 'valid' THEN 'окончание действия' ELSE 'срок выполнения' END||
        ' · '||to_char(s.deadline,'DD.MM.YYYY')||'. Откройте реестр в Библиотеке.'
      FROM sent s JOIN opening_register c ON c.id=s.card_id
    `);
    return result.rowCount;
  });
}
module.exports={sweep};
