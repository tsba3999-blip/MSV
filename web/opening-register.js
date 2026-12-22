(() => {
  'use strict';
  const root=document.getElementById('opening-root'), status=document.getElementById('opening-status');
  const path='/api/opening-register';
  const stages={before:'Подготовка до открытия',opening:'Открытие',after:'Эксплуатация после открытия',control:'Постоянный контроль'};
  const kinds={task:'Задача',document:'Документ',purchase:'Закупка'}, areas={hotel:'Гостиница',cafe:'Кафе'};
  const states={new:'Не начато',active:'В работе',review:'На проверке',done:'Готово',na:'Неприменимо'};
  const common=[['residence','Объект'],['area','Подразделение',areas],['stage','Этап',stages],['kind','Тип',kinds],
    ['title','Название'],['category','Категория'],['owner','Владелец'],['assignee','Ответственный'],
    ['status','Статус',states],['due','Срок','date'],['renew','Дата пересмотра или продления','date']];
  const spec={
    task:[['description','Описание']],
    document:[['obligation','Обязательность',{check:'Проверить применимость',required:'Обязательно',recommended:'Рекомендовано'}],
      ['onSite','Должен быть на объекте','checkbox'],['maintained','Должен вестись','checkbox'],
      ['renewable','Должен обновляться или продлеваться','checkbox'],['presenceVerified','Наличие подтверждено','checkbox'],
      ['reviewVerified','Проверено','checkbox'],['legalBasis','Основание'],['legalLink','Ссылка на основание','url'],
      ['storage','Место хранения'],['locationLink','Ссылка на документ','url'],['issuedOn','Дата оформления','date'],
      ['validUntil','Срок действия','date'],['interval','Периодичность']],
    purchase:[['unit','Единица'],['planned','Плановое количество','number'],['available','Имеется','number'],
      ['ordered','Заказано','number'],['received','Получено','number'],['budget','Бюджет, ₽','number'],
      ['price','Цена, ₽','number'],['supplier','Поставщик'],['frequency','Периодичность',{once:'Разовая',regular:'Регулярная',wear:'Замена по износу'}],
      ['interval','Интервал повторной закупки'],['threshold','Порог пополнения','number']]
  };
  const node=(tag,value)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;return n;};
  async function api(url='',method='GET',body){
    const r=await fetch(path+url,{method,credentials:'same-origin',cache:'no-store',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    const data=await r.json();
    if(!r.ok)throw new Error(data.error||'Не удалось выполнить операцию');
    return data;
  }
  function button(parent,title,handle){
    const b=node('button',title);
    b.type='button';b.className='msv-btn msv-btn--s msv-btn--secondary';
    b.onclick=async()=>{b.disabled=true;status.textContent='';try{await handle();}catch(e){status.textContent=e.message;}finally{b.disabled=false;}};
    parent.append(b);return b;
  }
  function field(parent,name,title,type,value){
    const label=node('label',title);
    const input=node(typeof type==='object'?'select':'input');
    input.name=name;input.className=type==='checkbox'?'':'msv-input';
    if(typeof type==='object'){
      for(const [key,display] of Object.entries(type)){const option=node('option',display);option.value=key;input.append(option);}
    }else{
      input.type=type||'text';
      if(type==='number'){input.min='0';input.step='any';}
    }
    if(type==='checkbox')input.checked=value===true;else if(value!=null)input.value=String(value).slice(0,type==='date'?10:Infinity);
    label.append(input);parent.append(label);return input;
  }
  const value=input=>input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?null:input.valueAsNumber):input.value;
  const options=list=>Object.fromEntries(list.map(item=>[item.id,item.title||item.name]));
  let data;
  const filters={};
  function renderForm(parent,row){
    const box=node('section'); parent.prepend(box);
    box.append(node('h2',row?'Редактировать карточку':'Новая карточка'));
    const form=node('form'), fields=node('div'), details=node('fieldset');
    fields.className='opening-fields';form.append(fields,details);box.append(form);
    const initial={...row,residence:row?.residence_id||data.residences[0]?.id,owner:row?.owner_id||data.self,
      assignee:row?.assignee_id,due:row?.due_on,renew:row?.renew_on};
    for(const [name,label,type] of common){
      const select=name==='residence'?options(data.residences):name==='owner'?options(data.people):
        name==='assignee'?{'':'Не назначен',...options(data.people)}:type;
      field(fields,name,label,select,initial[name]);
    }
    const recount=()=>{
      details.replaceChildren(node('legend','Сведения карточки'));
      const wrap=node('div');wrap.className='opening-fields';details.append(wrap);
      for(const [name,label,type] of spec[form.elements.kind.value])field(wrap,name,label,type,row?.details?.[name]);
    };
    form.elements.kind.onchange=recount;recount();
    button(form,'Сохранить',async()=>{
      if(!form.reportValidity())return;
      const body=Object.fromEntries(common.map(([key])=>[key,value(form.elements[key])]));
      body.details=Object.fromEntries(spec[body.kind].map(([key])=>[key,value(form.elements[key])]));
      body.revision=row?.revision;
      await api(row?'/'+row.id:'',row?'PUT':'POST',body);await load();
      status.textContent='Сохранено';
    });
    button(form,'Отмена',()=>box.remove());
    form.onsubmit=e=>e.preventDefault();
    box.scrollIntoView({block:'nearest'});
  }
  function dateOnly(date){return date?String(date).slice(0,10):'';}
  function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());}
  function deadlines(row){
    return [
      ...(['done','na'].includes(row.status)?[]:[row.due_on]),
      ...(row.status==='na'?[]:[row.renew_on,row.details.validUntil])
    ].map(dateOnly).filter(Boolean);
  }
  function render(){
    root.replaceChildren();
    if(data.residences.length)button(root,'Добавить карточку',()=>renderForm(root));
    const filter=node('section'), bar=node('form');filter.append(bar);root.append(filter);
    const groups={residence:['Объект',options(data.residences.length?data.residences:[...new Map(data.rows.map(row=>[row.residence_id,{id:row.residence_id,title:row.residence_title}])).values()])],
      stage:['Этап',stages],kind:['Тип',kinds],area:['Подразделение',areas],status:['Статус',states],
      category:['Категория',Object.fromEntries(data.rows.map(row=>[row.category,row.category]))],
      deadline:['Срок',{late:'Просрочено',soon:'Ближайшие 7 дней'}]};
    for(const [key,[label,opts]] of Object.entries(groups)){
      const control=field(bar,key,label,{'':'Все',...opts},filters[key]);
      control.onchange=()=>{filters[key]=control.value;drawCards();};
    }
    const cards=node('div');root.append(cards);
    function drawCards(){
      cards.replaceChildren();
      const now=today(),next=new Date(now+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+7);
      for(const [stage,name] of Object.entries(stages)){
        const block=node('section');block.append(node('h2',name));
        for(const row of data.rows){
          if(row.stage!==stage)continue;
          if(Object.entries(filters).some(([key,selected])=>selected&&key!=='deadline'&&String(key==='residence'?row.residence_id:row[key])!==selected))continue;
          const dates=deadlines(row),late=dates.some(d=>d<now),soon=dates.some(d=>d>=now&&d<=next.toISOString().slice(0,10));
          if(filters.deadline==='late'&&!late||filters.deadline==='soon'&&!soon)continue;
          const card=node('article');card.className='opening-card';
          card.append(node('strong',row.title),node('p',[row.residence_title,areas[row.area],kinds[row.kind],row.category,states[row.status]].join(' · ')));
          card.append(node('p','Ответственный — '+(row.assignee_name||'не назначен')+(row.due_on?' · срок '+dateOnly(row.due_on):'')+
            (row.renew_on?' · пересмотр '+dateOnly(row.renew_on):'')+(late?' · просрочено':'')));
          if(row.kind==='purchase'){
            const d=row.details;
            card.append(node('p',spec.purchase.find(field=>field[0]==='frequency')[2][d.frequency]+(d.unit?' · '+d.unit:'')));
            card.append(node('p',[
              ['План',d.planned],['В наличии',d.available],['Заказано',d.ordered],['Получено',d.received],['К закупке',row.remaining]
            ].map(([label,n])=>label+' '+(n??'—')).join(' · ')));
          }else if(row.kind==='document'){
            card.append(node('p',['Должен быть на объекте','Должен вестись','Должен обновляться или продлеваться'].filter((_,i)=>[row.details.onSite,row.details.maintained,row.details.renewable][i]).join(' · ')||'Признаки не указаны'));
          }else if(row.details.description){card.append(node('p',row.details.description));}
          const actions=node('div');actions.className='opening-actions';card.append(actions);
          if(row.canEdit){
            button(actions,'Редактировать',()=>renderForm(root,row));
            button(actions,'История',async()=>{
              const history=await api('/'+row.id+'/history');
              const list=node('ol');
              for(const item of history){
                const snapshot=item.snapshot, entry=node('li'), version=node('details'), values=node('ul');
                version.append(node('summary',new Date(item.recorded_at).toLocaleString('ru-RU')+' · '+item.actor+' · '+states[snapshot.status]+' · '+snapshot.title));
                values.append(node('li',stages[snapshot.stage]+' · '+areas[snapshot.area]+' · '+snapshot.category));
                if(snapshot.due_on)values.append(node('li','Срок '+dateOnly(snapshot.due_on)));
                if(snapshot.renew_on)values.append(node('li','Пересмотр '+dateOnly(snapshot.renew_on)));
                for(const [key,title,control] of spec[snapshot.kind]){
                  const current=snapshot.details[key];
                  if(current==null||current==='')continue;
                  const display=typeof current==='boolean'?(current?'да':'нет'):typeof control==='object'?(control[current]||current):current;
                  values.append(node('li',title+' — '+display));
                }
                version.append(values);entry.append(version);list.append(entry);
              }
              card.querySelector('ol')?.remove();card.append(list);
            });
          }
          if(!['done','na'].includes(row.status)&&(row.canEdit||String(row.assignee_id)===data.self)){
            button(actions,'Отметить выполненным',async()=>{await api('/'+row.id+'/done','POST',{revision:row.revision});await load();});
          }
          block.append(card);
        }
        if(block.children.length===1)block.append(node('p','Карточек нет.'));
        cards.append(block);
      }
    }
    drawCards();
    const signs=node('section');signs.append(node('h2','Вывески'),node('p','Входная группа в Старопименовском переулке. На Тверской вывесок не будет.'));
    for(const row of data.signs)signs.append(node('p',row.title+' · задача № '+row.id+' · '+(states[row.status]||row.status)));
    const tasks=node('a','Открыть «Задачи М²»');tasks.href='tasks.html';signs.append(tasks);
    const signResidences=data.residences.filter(item=>item.id==='t24');
    if(signResidences.length){
      const signForm=node('form');const residence=field(signForm,'residence','Объект',options(signResidences));
      const area=field(signForm,'area','Вывеска',areas);const assignee=field(signForm,'assignee','Ответственный',options(data.people));
      const due=field(signForm,'due','Срок','date');
      button(signForm,'Создать задачу с чек-листом',async()=>{await api('/signs','POST',{residence:residence.value,area:area.value,assignee:assignee.value,due:due.value});await load();});
      signForm.onsubmit=e=>e.preventDefault();signs.append(signForm);
    }
    root.append(signs);
  }
  async function load(){data=await api();root.hidden=false;status.textContent='';render();}
  load().catch(e=>{status.textContent=e.message;});
})();
