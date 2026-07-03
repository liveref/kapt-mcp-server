# K-apt(공동주택관리정보시스템) MCP 서버

국토교통부 공공데이터포털의 **공동주택 기본/상세 정보제공 서비스**(K-apt 데이터)를
Claude에서 바로 조회할 수 있게 해주는 **원격 MCP 서버**입니다.

Claude.ai의 "커넥터 추가 → 원격 MCP 서버 URL" 입력창에 이 서버를 배포한 뒤 나오는
`https://.../mcp` 주소를 넣으면 연동됩니다.

---

## 1. 사전 준비: 공공데이터포털 인증키 발급

1. https://www.data.go.kr 회원가입 및 로그인
2. 아래 두 API에 대해 **활용신청** (둘 다 자동승인, 무료)
   - [국토교통부_공동주택 기본 정보제공 서비스](https://www.data.go.kr/data/15058453/openapi.do)
   - (선택) 필요한 다른 K-apt/국토교통부 API도 함께 신청
3. 마이페이지 > 개발계정에서 **일반 인증키(Encoding)** 값을 복사
   - `serviceKey`로 사용할 값입니다. 반드시 **Encoding된 키**를 사용하세요(디코딩 키를 넣으면 `+`, `/` 등의 문자가 깨져 인증 오류가 납니다).

---

## 2. 로컬 테스트

```bash
npm install
export DATA_GO_KR_SERVICE_KEY="발급받은_인증키"
npm start
# -> K-apt MCP server listening on port 3000
```

정상 동작 확인:
```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

---

## 3. 배포해서 "원격 MCP 서버 URL" 만들기

이 샌드박스에서는 공개 URL을 직접 호스팅할 수 없으므로, 아래 중 하나에 배포해서
공개 HTTPS 주소를 받아야 합니다. (모두 무료 플랜으로 충분합니다)

### 옵션 A: Render.com (가장 간단)
1. 이 폴더를 GitHub 저장소로 push
2. https://render.com 에서 **New + → Web Service** 선택 후 저장소 연결
3. Build Command: `npm install`, Start Command: `npm start`
4. Environment 탭에서 `DATA_GO_KR_SERVICE_KEY` 환경변수 등록
5. 배포 완료 후 발급되는 주소가 `https://your-app.onrender.com` 이라면
   Claude에 등록할 URL은 **`https://your-app.onrender.com/mcp`**

### 옵션 B: Railway / Fly.io
동일한 방식(Node 앱 배포 + 환경변수 등록)으로 가능합니다.

### 옵션 C: Cloudflare Workers
Node/Express 대신 Workers 런타임에 맞게 포팅이 필요합니다(선택 시 별도로 도와드릴 수 있습니다).

---

## 4. Claude에 연결

1. Claude.ai → 설정 → 커넥터(Connectors) → "사용자 지정 커넥터 추가"
2. **원격 MCP 서버 URL**에 `https://배포주소/mcp` 입력
3. 저장 후 대화에서 도구 사용 활성화

---

## 5. 제공 도구(Tools)

| 도구 | 설명 |
|---|---|
| `get_apt_basis_info` | 단지코드(kaptCode)로 공동주택 기본정보 조회 (주소, 세대수, 동수, 난방방식 등) |
| `get_apt_detail_info` | 단지코드(kaptCode)로 공동주택 상세정보 조회 (관리인원, 계약업체, 승강기·주차 현황 등) |
| `call_data_go_kr_api` | 임의의 data.go.kr API를 baseUrl/path/params로 직접 호출 (예: 단지 목록 조회, 관리비 정보 등 추가 API 대응용) |

> **단지코드(kaptCode)를 모르는 경우**: `call_data_go_kr_api` 도구로
> `국토교통부_공동주택 단지 목록제공 서비스`(활용신청 후 발급되는 Swagger 문서 기준
> baseUrl/path/params)를 호출해 먼저 단지코드를 조회한 뒤 위 두 도구를 사용하세요.
> data.go.kr은 API마다 정확한 파라미터명이 조금씩 다르므로, 활용신청 승인 후
> 포털에서 제공하는 Swagger 문서의 파라미터명을 그대로 `params`에 넣어주면 됩니다.

---

## 6. 참고

- 관리비 관련 API(공용관리비, 개별사용료 등)도 같은 방식(`call_data_go_kr_api`)으로
  바로 연동 가능합니다. 자주 쓰신다면 전용 도구로 추가해드릴 수 있으니 말씀해주세요.
- 이 서버는 stateless HTTP 방식(Streamable HTTP)으로 동작하며 세션을 저장하지 않습니다.
