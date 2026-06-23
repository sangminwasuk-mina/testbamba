let currentRoomId = null;
let isHost = false;
let roomUnsubscribe = null;
let roomsListUnsubscribe = null;

// ============================================
// 로비 및 방 관리
// ============================================

window.openMultiplayerLobby = function(btn) {
    if (!window.currentUserData) {
        alert("멀티플레이를 하려면 로그인이 필요합니다.");
        openAccountMenu();
        return;
    }
    
    // UI 전환
    if(btn) {
        btn.style.transform = 'scale(0.9)';
        setTimeout(() => btn.style.transform = '', 100);
    }
    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('multi-lobby-overlay').classList.remove('hidden');
    
    refreshRoomList();
};

window.refreshRoomList = function() {
    const container = document.getElementById('room-list-container');
    container.innerHTML = '<div style="color:#bdc3c7; text-align:center; padding:20px;">불러오는 중...</div>';
    
    if (roomsListUnsubscribe) {
        roomsListUnsubscribe();
    }
    
    const roomsRef = window.collection(window.firebaseDb, "rooms");
    roomsListUnsubscribe = window.onSnapshot(roomsRef, (snapshot) => {
        container.innerHTML = '';
        let count = 0;
        
        snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.status === 'waiting' || data.status === 'playing') {
                count++;
                const isFull = data.players && data.players.length >= 2;
                const lockIcon = data.password ? '🔒' : '🔓';
                const statusText = data.status === 'playing' ? '<span style="color:#e74c3c">게임 중</span>' : 
                                   (isFull ? '<span style="color:#e74c3c">가득 참</span>' : '<span style="color:#2ecc71">대기 중</span>');
                
                const btnHtml = `
                    <div style="background:rgba(255,255,255,0.05); border:1px solid #7f8c8d; border-radius:5px; padding:15px; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <div style="font-size:20px; font-weight:bold; color:white; margin-bottom:5px;">
                                ${lockIcon} ${data.name}
                            </div>
                            <div style="font-size:14px; color:#bdc3c7;">
                                방장: ${data.hostName} | 인원: ${data.players ? data.players.length : 0}/2 | 상태: ${statusText}
                            </div>
                        </div>
                        <button class="menu-btn" onclick="openJoinRoomModal('${docSnap.id}', ${data.password ? 'true' : 'false'})" 
                            style="font-size:16px; padding:8px 20px; width:auto; min-width:auto; border-color:${isFull || data.status==='playing' ? '#7f8c8d' : '#3498db'}; ${isFull || data.status==='playing' ? 'pointer-events:none; opacity:0.5;' : ''}">
                            입장하기
                        </button>
                    </div>
                `;
                container.innerHTML += btnHtml;
            }
        });
        
        if (count === 0) {
            container.innerHTML = '<div style="color:#bdc3c7; text-align:center; padding:20px;">현재 생성된 방이 없습니다.</div>';
        }
    }, (error) => {
        console.error("방 목록 로드 실패:", error);
        container.innerHTML = '<div style="color:#e74c3c; text-align:center; padding:20px;">방 목록을 불러오지 못했습니다.</div>';
    });
};

window.openCreateRoomModal = function() {
    document.getElementById('create-room-name').value = `${window.currentUserData.nickname}의 방`;
    document.getElementById('create-room-pw').value = '';
    document.getElementById('create-room-overlay').classList.remove('hidden');
};

window.handleCreateRoom = async function() {
    const name = document.getElementById('create-room-name').value.trim();
    const pw = document.getElementById('create-room-pw').value;
    
    if (!name || !pw) {
        alert("방 제목과 비밀번호를 모두 입력해주세요.");
        return;
    }
    
    const roomsRef = window.collection(window.firebaseDb, "rooms");
    try {
        const newRoom = await window.addDoc(roomsRef, {
            name: name,
            password: pw,
            hostUid: window.currentUserData.uid,
            hostName: window.currentUserData.nickname,
            players: [window.currentUserData.uid],
            status: 'waiting',
            createdAt: new Date().toISOString(),
            p1Ready: false,
            p2Ready: false,
            p1Char: null,
            p2Char: null,
            p1Name: window.currentUserData.nickname,
            p2Name: null
        });
        
        document.getElementById('create-room-overlay').classList.add('hidden');
        joinRoomInternal(newRoom.id, true);
    } catch(e) {
        console.error(e);
        alert("방 생성 실패: " + e.message);
    }
};

window.openJoinRoomModal = function(roomId, hasPassword) {
    if (!hasPassword) {
        joinRoomInternal(roomId, false, "");
        return;
    }
    document.getElementById('join-room-id').value = roomId;
    document.getElementById('join-room-pw').value = '';
    document.getElementById('room-pw-overlay').classList.remove('hidden');
};

window.handleJoinRoom = async function() {
    const roomId = document.getElementById('join-room-id').value;
    const pw = document.getElementById('join-room-pw').value;
    if (!pw) { alert("비밀번호를 입력해주세요."); return; }
    document.getElementById('room-pw-overlay').classList.add('hidden');
    joinRoomInternal(roomId, false, pw);
};

async function joinRoomInternal(roomId, isCreatingHost, password = "") {
    try {
        const roomRef = window.doc(window.firebaseDb, "rooms", roomId);
        
        if (!isCreatingHost) {
            const roomSnap = await window.getDoc(roomRef);
            if (!roomSnap.exists()) {
                alert("방이 존재하지 않습니다.");
                return;
            }
            const data = roomSnap.data();
            if (data.password && data.password !== password) {
                alert("비밀번호가 틀렸습니다.");
                return;
            }
            if (data.players && data.players.length >= 2) {
                alert("방이 가득 찼습니다.");
                return;
            }
            
            // 2번째 플레이어로 방에 등록
            await window.updateDoc(roomRef, {
                players: [...data.players, window.currentUserData.uid],
                p2Name: window.currentUserData.nickname
            });
        }
        
        // 성공적으로 접속 (방장 또는 참가자)
        currentRoomId = roomId;
        isHost = isCreatingHost;
        
        // 캐릭터 선택창으로 이동
        goToMultiplayerCharSelect();
        
    } catch(e) {
        alert("방 접속 에러: " + e.message);
    }
}

function goToMultiplayerCharSelect() {
    document.getElementById('multi-lobby-overlay').classList.add('hidden');
    
    // 캐릭터 선택창 재활용
    currentMode = 'multiplayer';
    const label = document.getElementById('char-select-mode-label');
    label.textContent = '멀티 플레이 - ' + (isHost ? '방장' : '참가자');
    label.style.color = '#3498db';
    
    // CPU 선택 블록 숨기기
    const cpuBlock = document.getElementById('cpu-select-block');
    if (cpuBlock) cpuBlock.style.display = 'none';
    
    document.getElementById('char-select-screen').classList.remove('hidden');
}

// BATTLE START / 결정 버튼 클릭 시 오버라이드
window.confirmCharacterSelection = async function(btn) {
    if (!selectedCharId) {
        alert("캐릭터를 선택해주세요!");
        return;
    }
    
    if(btn) {
        btn.style.transform = 'scale(0.9)';
        setTimeout(() => btn.style.transform = '', 100);
    }
    
    try {
        // Firebase 방 정보에 캐릭터 기록 및 대기실로 이동
        const roomRef = window.doc(window.firebaseDb, "rooms", currentRoomId);
        
        if (isHost) {
            await window.updateDoc(roomRef, { p1Char: selectedCharId, p1Ready: true });
        } else {
            await window.updateDoc(roomRef, { p2Char: selectedCharId, p2Ready: true });
        }
        
        // 대기실 UI 켜기
        document.getElementById('char-select-screen').classList.add('hidden');
        document.getElementById('multi-waiting-room').classList.remove('hidden');
        
        // 실시간 대기실 상태 리스닝
        startWaitingRoomListener();
        
    } catch(e) {
        console.error(e);
        alert("캐릭터 확정 실패: " + e.message);
    }
};

function startWaitingRoomListener() {
    if (roomUnsubscribe) roomUnsubscribe();
    
    const roomRef = window.doc(window.firebaseDb, "rooms", currentRoomId);
    roomUnsubscribe = window.onSnapshot(roomRef, (snapshot) => {
        if (!snapshot.exists()) {
            alert("방장이 방을 폭파했습니다.");
            leaveMultiplayerRoom();
            return;
        }
        
        const data = snapshot.data();
        
        // 내 캐릭터 렌더링
        const myCharId = isHost ? data.p1Char : data.p2Char;
        const myName = isHost ? data.p1Name : data.p2Name;
        
        if (myCharId && CHAR_COMPENDIUM[myCharId]) {
            document.getElementById('waiting-my-char').innerHTML = `<div style="width:100px; height:100px;">${CHAR_COMPENDIUM[myCharId].svgIcon}</div>`;
        }
        document.getElementById('waiting-my-name').textContent = myName || '알 수 없음';
        
        // 상대방 상태
        const oppName = isHost ? data.p2Name : data.p1Name;
        const oppReady = isHost ? data.p2Ready : data.p1Ready;
        
        const oppCharEl = document.getElementById('waiting-opp-char');
        const oppNameEl = document.getElementById('waiting-opp-name');
        const oppStatusEl = document.getElementById('waiting-opp-status');
        
        if (oppName) {
            oppNameEl.textContent = '??? (비공개)'; // 상대방 캐릭터 이름은 숨김
            if (oppReady) {
                oppCharEl.innerHTML = `<span style="font-size:80px;">✅</span>`;
                oppStatusEl.textContent = "준비 완료!";
                oppStatusEl.style.color = "#2ecc71";
            } else {
                oppCharEl.innerHTML = `<span style="font-size:80px;">⏳</span>`;
                oppStatusEl.textContent = "캐릭터 고르는 중...";
                oppStatusEl.style.color = "#f39c12";
            }
        } else {
            oppCharEl.innerHTML = '?';
            oppNameEl.textContent = '비공개';
            oppStatusEl.textContent = "접속 대기 중...";
            oppStatusEl.style.color = "#95a5a6";
        }
        
        // 방장인 경우 둘 다 준비되면 게임 시작 버튼 표시
        if (isHost && data.p1Ready && data.p2Ready) {
            document.getElementById('btn-start-multi').style.display = 'block';
            document.getElementById('waiting-room-message').textContent = '상대방이 준비를 마쳤습니다! 게임을 시작하세요.';
        } else if (!isHost && data.p1Ready && data.p2Ready) {
            document.getElementById('waiting-room-message').textContent = '방장이 게임을 시작하기를 기다리는 중...';
        }
        
        // 게임 시작 상태가 되면 WebRTC 시그널링 진입 (후속 작업)
        if (data.status === 'playing') {
            // 게임 시작 로직
            alert("게임 시작! WebRTC 준비...");
        }
    });
}

window.leaveMultiplayerRoom = async function() {
    if (roomUnsubscribe) {
        roomUnsubscribe();
        roomUnsubscribe = null;
    }
    
    if (currentRoomId) {
        try {
            const roomRef = window.doc(window.firebaseDb, "rooms", currentRoomId);
            if (isHost) {
                // 방장이 나가면 방 폭파
                await window.deleteDoc(roomRef);
            } else {
                // 참가자가 나가면 방에서 제거
                const roomSnap = await window.getDoc(roomRef);
                if (roomSnap.exists()) {
                    const data = roomSnap.data();
                    const newPlayers = data.players.filter(uid => uid !== window.currentUserData.uid);
                    await window.updateDoc(roomRef, {
                        players: newPlayers,
                        p2Name: null,
                        p2Char: null,
                        p2Ready: false
                    });
                }
            }
        } catch(e) {
            console.error("방 나가기 처리 중 오류:", e);
        }
    }
    
    currentRoomId = null;
    isHost = false;
    
    // UI 초기화
    document.getElementById('btn-start-multi').style.display = 'none';
    document.getElementById('multi-waiting-room').classList.add('hidden');
    document.getElementById('char-select-screen').classList.add('hidden');
    document.getElementById('multi-lobby-overlay').classList.remove('hidden');
    
    refreshRoomList();
};
window.startMultiplayerGame = async function() {
    if (!isHost || !currentRoomId) return;
    try {
        const roomRef = window.doc(window.firebaseDb, "rooms", currentRoomId);
        await window.updateDoc(roomRef, { status: 'playing' });
        // WebRTC P2P 연결 시작 로직 등은 다음 단계에서 구현
    } catch(e) {
        console.error(e);
        alert("게임 시작 실패: " + e.message);
    }
};
