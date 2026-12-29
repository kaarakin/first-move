(function(){
  'use strict';
  const puzzle = window.ENDGAME;
  if (!puzzle) throw new Error('Endgame data missing');
  const $ = id => document.getElementById(id);
  const board = $('board');
  const pieceGlyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
  const pieceName={k:'король',q:'ферзь',r:'ладья',b:'слон',n:'конь',p:'пешка'};
  const files='abcdefgh';
  let nodeId, currentFen, selected, lastMove, hintSquares, hintLevel, locked, finished, turn, ply, history, timer, promotionChoices;
  function currentNode(){return puzzle.nodes[nodeId]}
  function parseFen(fen){
    const cells={};
    fen.split(' ')[0].split('/').forEach((rank,y)=>{
      let x=0;
      for (const c of rank){
        if (/\d/.test(c)) x+=Number(c);
        else {cells[files[x]+(8-y)]=c;x++}
      }
    });
    return cells;
  }
  function legalFrom(square){
    return (currentNode()?.legal||[]).filter(m=>m.slice(0,2)===square);
  }
  function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
  function updateControls(){
    $('hint').disabled=locked||finished;
    $('restart').disabled=locked;
    $('turn-dot').classList.toggle('black',turn==='black');
    $('turn-label').textContent=finished?'Мат':turn==='black'?'Ход чёрных':'Твой ход';
    $('move-count').textContent=finished?'Задача решена':'Ход '+Math.min(ply,puzzle.moves)+' из '+puzzle.moves;
    $('notation').replaceChildren();
    for(let i=0;i<history.length;i+=2){
      const span=document.createElement('span');
      span.textContent=(i/2+1)+'. '+history[i]+(history[i+1]?' '+history[i+1]:'');
      $('notation').appendChild(span);
    }
  }
  function renderBoard(){
    const pieces=parseFen(currentFen);
    const active=selected?legalFrom(selected).map(m=>m.slice(2,4)):[];
    const fragment=document.createDocumentFragment();
    for(let y=0;y<8;y++){
      for(let x=0;x<8;x++){
        const coord=files[x]+(8-y), p=pieces[coord];
        const square=document.createElement('button');
        square.type='button';square.className='square '+((x+y)%2?'dark':'light');
        square.dataset.square=coord;
        if(p) square.classList.add('occupied');
        if(lastMove&&[lastMove.slice(0,2),lastMove.slice(2,4)].includes(coord))square.classList.add('last');
        if(selected===coord)square.classList.add('selected');
        if(active.includes(coord))square.classList.add('legal');
        if(hintSquares.includes(coord))square.classList.add('hint');
        if(finished&&p==='k')square.classList.add('check');
        square.setAttribute('aria-label',coord+(p?', '+(p===p.toUpperCase()?'белая фигура: ':'чёрная фигура: ')+pieceName[p.toLowerCase()]:''));
        square.setAttribute('aria-disabled',String(locked||finished));
        square.addEventListener('click',()=>handleSquare(coord));
        if(p){
          const piece=document.createElement('span');
          piece.className='piece '+(p===p.toUpperCase()?'white':'black');
          piece.textContent=pieceGlyph[p.toLowerCase()];piece.setAttribute('aria-hidden','true');
          square.appendChild(piece);
        }
        if(x===0){
          const rank=document.createElement('span');rank.className='coord rank';rank.textContent=8-y;rank.setAttribute('aria-hidden','true');square.appendChild(rank);
        }
        if(y===7){
          const file=document.createElement('span');file.className='coord file';file.textContent=files[x];file.setAttribute('aria-hidden','true');square.appendChild(file);
        }
        fragment.appendChild(square);
      }
    }
    board.replaceChildren(fragment);updateControls();
  }
  function handleSquare(coord){
    if(locked||finished||!promotionHidden())return;
    const pieces=parseFen(currentFen);
    if(selected){
      if(coord===selected){selected=null;renderBoard();return}
      const moves=legalFrom(selected).filter(m=>m.slice(2,4)===coord);
      if(moves.length>1){openPromotion(moves);return}
      if(moves.length===1){attempt(moves[0]);return}
    }
    if(pieces[coord]&&pieces[coord]===pieces[coord].toUpperCase()&&legalFrom(coord).length){
      selected=coord;
      renderBoard();
    }else{
      selected=null;renderBoard();
    }
  }
  function promotionHidden(){return $('promotion').hidden}
  function openPromotion(moves){
    promotionChoices=moves;
    const choices=$('promotion-choices');choices.replaceChildren();
    for(const type of ['q','r','b','n']){
      const m=moves.find(v=>v[4]===type);if(!m)continue;
      const button=document.createElement('button');
      button.type='button';button.className='promote';button.textContent=pieceGlyph[type];
      button.setAttribute('aria-label',pieceName[type]);button.addEventListener('click',()=>{closePromotion();attempt(m)});
      choices.appendChild(button);
    }
    $('promotion').hidden=false;choices.firstElementChild?.focus();
  }
  function closePromotion(){$('promotion').hidden=true;promotionChoices=[]}
  function attempt(move){
    if(locked||finished)return;
    const entry=currentNode()?.good[move];
    selected=null;hintSquares=[];hintLevel=0;
    if(!entry){
      status('Этот ход не сохраняет мат в нужное число ходов. Попробуй ещё раз.',true);
      renderBoard();return;
    }
    locked=true;currentFen=entry.after;lastMove=move;history.push(entry.san);turn='black';
    status(entry.mate?'Мат!':'Хороший ход. Чёрные отвечают…');renderBoard();
    const delay=matchMedia('(prefers-reduced-motion: reduce)').matches?0:entry.mate?750:580;
    timer=setTimeout(()=>{
      if(entry.mate){finished=true;locked=false;turn='white';renderBoard();showGift(true);return}
      const response=entry.reply;
      history.push(response.san);currentFen=response.after;lastMove=response.move;nodeId=response.next;
      ply++;turn='white';locked=false;hintLevel=0;
      status('Твой ход. Найди продолжение.');renderBoard();
    },delay);
  }
  function hint(){
    if(locked||finished)return;
    const answer=Object.keys(currentNode().good)[0];
    hintLevel++;
    selected=answer.slice(0,2);
    hintSquares=[selected];
    if(hintLevel===1)status('Попробуй сделать ход этой фигурой.');
    else{hintSquares.push(answer.slice(2,4));status('Искомая клетка: '+answer.slice(2,4)+'.')}
    renderBoard();
  }
  function showGift(solved){
    clearTimeout(timer);locked=true;closePromotion();
    $('heading').hidden=true;$('controls').hidden=true;$('reveal').hidden=false;
    document.querySelector('.paper').classList.add('solved');
    document.querySelector('.paper').classList.toggle('skipped',!solved);
    $('result').textContent=solved?'КРАСИВЫЙ МАТ. А ТЕПЕРЬ…':'НАШЕ СВИДАНИЕ';
    $('game').hidden=!solved;
    $('reveal-title').focus({preventScroll:true});
  }
  function reset(){
    clearTimeout(timer);closePromotion();
    nodeId=puzzle.root;currentFen=currentNode().fen;selected=null;lastMove=null;hintSquares=[];hintLevel=0;
    locked=false;finished=false;turn='white';ply=1;history=[];
    $('game').hidden=false;$('heading').hidden=false;$('controls').hidden=false;$('reveal').hidden=true;
    document.querySelector('.paper').classList.remove('solved','skipped');
    status('Выбери фигуру и клетку назначения.');renderBoard();
  }
  $('hint').addEventListener('click',hint);
  $('restart').addEventListener('click',reset);
  $('skip').addEventListener('click',()=>showGift(false));
  $('replay').addEventListener('click',reset);
  $('cancel-promotion').addEventListener('click',closePromotion);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!promotionHidden())closePromotion()});
  reset();
})();
