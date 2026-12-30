(function(){
  'use strict';
  const puzzle = window.ENDGAME;
  if (!puzzle) throw new Error('Endgame data missing');
  const $ = id => document.getElementById(id);
  const board = $('board');
  const progress = $('move-progress');
  const progressSteps = [];
  progress.setAttribute('aria-valuemax',String(puzzle.moves));
  for(let i=0;i<puzzle.moves;i++){
    const step=document.createElement('span');
    step.className='progress-step';
    step.setAttribute('aria-hidden','true');
    step.textContent=String(i+1);
    progress.appendChild(step);
    progressSteps.push(step);
  }

  const pieceGlyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
  const pieceName={k:'король',q:'ферзь',r:'ладья',b:'слон',n:'конь',p:'пешка'};
  const files='abcdefgh';
  const moveDuration=240;
  let activeMotion=null;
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
  function status(text,error=false){
    const message=$('status');
    message.textContent=text;
    message.classList.toggle('error',error);
    message.classList.remove('shake');
    if(error){
      // Restart the animation even when an identical wrong move is repeated immediately.
      void message.offsetWidth;
      message.classList.add('shake');
    }
  }
  function updateProgress(){
    // History contains only accepted moves: white, black, white, black…
    // Count white moves as soon as they are accepted, before Black replies.
    const completed=Math.min(puzzle.moves,Math.ceil(history.length/2));
    progress.setAttribute('aria-valuenow',String(completed));
    progress.setAttribute('aria-valuetext','Выполнено ходов: '+completed+' из '+puzzle.moves);
    progressSteps.forEach((step,i)=>{
      const done=i<completed;
      step.classList.toggle('done',done);
      step.classList.toggle('current',i===completed);
      const label=done?'✓':String(i+1);
      if(step.textContent!==label)step.textContent=label;
    });
  }
  function updateControls(){
    updateProgress();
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
  function stopMotion(){
    if(!activeMotion)return;
    const motion=activeMotion;
    activeMotion=null;
    motion.animation.onfinish=null;
    motion.animation.oncancel=null;
    motion.animation.cancel();
    motion.destination.classList.remove('in-flight');
    motion.overlay.remove();
  }
  function animateMove(move,destination,onDone){
    if(!destination||matchMedia('(prefers-reduced-motion: reduce)').matches||typeof board.animate!=='function'){
      onDone?.();
      return;
    }
    const from=move.slice(0,2),to=move.slice(2,4);
    const x=files.indexOf(from[0]),y=8-Number(from[1]);
    const dx=files.indexOf(to[0])-x,dy=8-Number(to[1])-y;
    const overlay=document.createElement('span');
    overlay.className='moving-piece';
    overlay.setAttribute('aria-hidden','true');
    // Percentages follow the board's grid even when its dimensions change.
    overlay.style.left=(x*12.5)+'%';
    overlay.style.top=(y*12.5)+'%';
    overlay.appendChild(destination.cloneNode(true));
    board.appendChild(overlay);
    destination.classList.add('in-flight');
    let animation;
    try{
      animation=overlay.animate(
        [{transform:'translate(0%, 0%)'},{transform:'translate('+(dx*100)+'%, '+(dy*100)+'%)'}],
        {duration:moveDuration,easing:'cubic-bezier(.22,.7,.25,1)',fill:'both'}
      );
    }catch(error){
      destination.classList.remove('in-flight');
      overlay.remove();
      onDone?.();
      return;
    }
    const motion={animation,overlay,destination};
    activeMotion=motion;
    const finish=()=>{
      if(activeMotion!==motion)return;
      stopMotion();
      onDone?.();
    };
    animation.onfinish=finish;
    animation.oncancel=finish;
  }
  function renderBoard(move=null,onMotionDone=null){
    stopMotion();
    let movingPiece=null;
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
          if(move&&coord===move.slice(2,4))movingPiece=piece;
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
    if(move)animateMove(move,movingPiece,onMotionDone);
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
    status(entry.mate?'Мат!':'Хороший ход. Чёрные отвечают…');renderBoard(move);
    const delay=matchMedia('(prefers-reduced-motion: reduce)').matches?0:entry.mate?750:580;
    timer=setTimeout(()=>{
      if(entry.mate){finished=true;locked=false;turn='white';renderBoard();showGift(true);return}
      const response=entry.reply;
      history.push(response.san);currentFen=response.after;lastMove=response.move;nodeId=response.next;
      ply++;hintLevel=0;
      // Keep input locked until the black piece reaches its destination.
      renderBoard(response.move,()=>{
        turn='white';locked=false;
        status('Твой ход. Найди продолжение.');renderBoard();
      });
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
    clearTimeout(timer);stopMotion();locked=true;closePromotion();
    $('heading').hidden=true;$('controls').hidden=true;$('reveal').hidden=false;
    document.querySelector('.paper').classList.add('solved');
    document.querySelector('.paper').classList.toggle('skipped',!solved);
    $('result').textContent=solved?'КРАСИВЫЙ МАТ. А ТЕПЕРЬ…':'НАШЕ СВИДАНИЕ';
    $('game').hidden=!solved;
    $('reveal-title').focus({preventScroll:true});
  }
  function reset(){
    clearTimeout(timer);stopMotion();closePromotion();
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
