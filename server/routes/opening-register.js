'use strict';

const auth = require('../lib/auth');
const {json, fail, readJson} = require('../lib/http');
const {query, tx} = require('../lib/db');
const register = require('../lib/opening-register');
const ORIGIN = 'https://go.1msv.ru';

async function actor(q, uid) {
  return (await q(`SELECT u.id,u.name,u.role,u.is_active,p.place
     FROM users u LEFT JOIN staff_profiles p ON p.user_id=u.id WHERE u.id=$1`, [uid])).rows[0];
}
function guard(user) {
  if (!user?.is_active || !['admin','moderator','staff'].includes(user.role)) register.fail('Нет доступа к реестру',403);
}
function wrap(fn, write = false) {
  return async (req,res) => {
    const session=auth.readSession(req);
    if (!session) return fail(res,401,'Войдите в GO');
    if (req.previewSession || req.previewActor) return fail(res,403,'Откройте свой кабинет');
    if (write && (req.headers.origin!==ORIGIN || !String(req.headers['content-type']).startsWith('application/json'))) {
      return fail(res,403,'Откройте реестр на сайте GO');
    }
    res.setHeader('Cache-Control','no-store');
    try { json(res,200,await fn(session.uid,req,write?await readJson(req,16384):null)); }
    catch (error) { if (error.status) return fail(res,error.status,error.message); throw error; }
  };
}
module.exports = route => {
  route('GET','/api/opening-register',wrap(async uid=>{
    const user=await actor(query,uid); guard(user);
    const rows=(await query(`SELECT c.*,to_char(c.due_on,'YYYY-MM-DD') AS due_on,to_char(c.renew_on,'YYYY-MM-DD') AS renew_on,h.title AS residence_title,u.name AS assignee_name
      FROM opening_register c JOIN residences h ON h.id=c.residence_id LEFT JOIN users u ON u.id=c.assignee_id
      WHERE $2='admin' OR ($2='moderator' AND ($3='all' OR c.residence_id=$3))
         OR c.owner_id=$1 OR c.assignee_id=$1
      ORDER BY c.due_on NULLS LAST,c.id`,[uid,user.role,user.place??null])).rows;
    const manages=user.role==='admin'||user.role==='moderator';
    const residences=manages?(await query("SELECT id,title FROM residences WHERE $1='admin' OR $2='all' OR id=$2 ORDER BY title",[user.role,user.place??null])).rows:[];
    const people=manages?(await query("SELECT id,name FROM users WHERE is_active AND role IN ('admin','moderator','staff') ORDER BY name")).rows:[];
    const signs=(await query(`SELECT l.residence_id,l.area,t.id,t.title,t.status,t.due_on,t.assignee_id,t.creator_id,t.watcher_ids
      FROM opening_sign_tasks l JOIN work_tasks t ON t.id=l.task_id
      WHERE $2='admin' OR ($2='moderator' AND ($3='all' OR l.residence_id=$3))
         OR t.creator_id=$1 OR t.assignee_id=$1 OR $1=ANY(t.watcher_ids)
      ORDER BY l.residence_id,l.area`,[uid,user.role,user.place??null])).rows;
    return {signs,rows:rows.map(row=>({...row,canEdit:register.access(user,row.residence_id,row.owner_id,row.assignee_id)==='edit',remaining:row.kind==='purchase'?register.remaining(row.details):null})),residences,people,self:String(uid)};
  }));
  route('POST','/api/opening-register/signs',wrap(async(uid,req,body)=>tx(async q=>{
    const user=await actor(q,uid);guard(user);
    const residence=body?.residence;
    if(residence!=='t24'||register.access(user,residence)!=='edit') register.fail('Нет доступа к объекту',403);
    const area=body.area;
    if(!['hotel','cafe'].includes(area))register.fail('Выберите гостиницу или кафе');
    const assignee=register.id(body.assignee);
    await q("SELECT pg_advisory_xact_lock(hashtext($1))",['opening-sign:'+residence+':'+area]);
    const existing=(await q('SELECT task_id FROM opening_sign_tasks WHERE residence_id=$1 AND area=$2',[residence,area])).rows[0];
    if(existing)return {id:String(existing.task_id)};
    const service=require('../lib/work-tasks').createService({query:q,tx:fn=>fn(q)});
    const task=await service.create(uid,{
      title:area==='hotel'?'Вывеска гостиницы':'Вывеска кафе', residenceId:residence, assigneeId:assignee, dueOn:body.due||null,
      description:'Входная группа в Старопименовском переулке. На Тверской вывесок не будет.',
      checklist:['Подтвердить адрес, фасад и место монтажа','Получить согласие собственника и подтвердить право размещения','Проверить ОКН, зоны охраны, концепцию фасада и АГР','Проверить актуальные требования и необходимость согласования по ПП Москвы № 902-ПП','Определить конструкцию, параметры и электрику','Выбрать подрядчика, оформить договор и обслуживание','Принять монтаж и подтвердить готовность']
    });
    await q('INSERT INTO opening_sign_tasks(residence_id,area,task_id) VALUES($1,$2,$3)',[residence,area,task.id]);
    return {id:String(task.id)};
  }),true));
  route('GET','/api/opening-register/:id/history',wrap(async (uid,req)=>{
    const user=await actor(query,uid);guard(user);
    const key=register.id(req.params.id);
    const row=(await query('SELECT residence_id,owner_id,assignee_id FROM opening_register WHERE id=$1',[key])).rows[0];
    if (!row||register.access(user,row.residence_id,row.owner_id,row.assignee_id)!=='edit') register.fail('Карточка не найдена',404);
    return (await query(`SELECT h.revision,h.recorded_at,h.snapshot,u.name AS actor
      FROM opening_register_history h JOIN users u ON u.id=h.actor_id WHERE h.card_id=$1 ORDER BY h.revision DESC`,[key])).rows;
  }));
  async function record(q, row, uid) {
    await q('INSERT INTO opening_register_history(card_id,revision,actor_id,snapshot) VALUES($1,$2,$3,$4)',
      [row.id,row.revision,uid,JSON.stringify(row)]);
    return row;
  }
  async function save(uid, req, body) {
    const input=register.input(body);
    return tx(async q=>{
      const user=await actor(q,uid);guard(user);
      const key=req.params?.id?register.id(req.params.id):null;
      const edit=key?(await q('SELECT * FROM opening_register WHERE id=$1 FOR UPDATE',[key])).rows[0]:null;
      if (key && (!edit || register.access(user,edit.residence_id,edit.owner_id,edit.assignee_id)!=='edit')) register.fail('Карточка не найдена',404);
      if (register.access(user,input.residence)!=='edit') register.fail('Нет доступа к объекту',403);
      if (edit && body.revision!==edit.revision) register.fail('Карточка изменилась. Обновите её.',409);
      if (!(await q('SELECT id FROM residences WHERE id=$1',[input.residence])).rowCount) register.fail('Объект не найден');
      const ids=[...new Set([input.owner,input.assignee].filter(Boolean))];
      const count=(await q("SELECT id FROM users WHERE id=ANY($1::bigint[]) AND is_active AND role IN ('admin','moderator','staff')",[ids])).rowCount;
      if(count!==ids.length)register.fail('Выберите действующего сотрудника');
      const fields=[input.residence,input.area,input.stage,input.kind,input.title,input.category,
        input.owner,input.assignee,input.status,input.due,input.renew,JSON.stringify(input.details)];
      const row=(await (edit?q(`UPDATE opening_register SET residence_id=$1,area=$2,stage=$3,kind=$4,title=$5,
        category=$6,owner_id=$7,assignee_id=$8,status=$9,due_on=$10,renew_on=$11,details=$12,
        revision=revision+1,updated_at=now() WHERE id=$13 RETURNING *,to_char(due_on,'YYYY-MM-DD') AS due_on,to_char(renew_on,'YYYY-MM-DD') AS renew_on`,[...fields,key]):
        q(`INSERT INTO opening_register(residence_id,area,stage,kind,title,category,owner_id,assignee_id,status,due_on,renew_on,details)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *,to_char(due_on,'YYYY-MM-DD') AS due_on,to_char(renew_on,'YYYY-MM-DD') AS renew_on`,fields))).rows[0];
      return record(q,row,uid);
    });
  }
  route('POST','/api/opening-register',wrap(save,true));
  route('PUT','/api/opening-register/:id',wrap(save,true));
  route('POST','/api/opening-register/:id/done',wrap(async (uid,req,body)=>tx(async q=>{
    const user=await actor(q,uid);guard(user);
    const key=register.id(req.params.id);
    const row=(await q('SELECT * FROM opening_register WHERE id=$1 FOR UPDATE',[key])).rows[0];
    if(!row || (String(row.assignee_id)!==String(uid) && register.access(user,row.residence_id)!=='edit')) register.fail('Карточка не найдена',404);
    if(row.revision!==body?.revision)register.fail('Карточка изменилась. Обновите её.',409);
    if(['done','na'].includes(row.status))register.fail('Карточка уже закрыта',409);
    const saved=(await q("UPDATE opening_register SET status='done',revision=revision+1,updated_at=now() WHERE id=$1 RETURNING *,to_char(due_on,'YYYY-MM-DD') AS due_on,to_char(renew_on,'YYYY-MM-DD') AS renew_on",[key])).rows[0];
    return record(q,saved,uid);
  }),true));
};
