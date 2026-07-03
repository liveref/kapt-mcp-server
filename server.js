import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

// ------------------------------------------------------------------
// 환경변수
//   DATA_GO_KR_SERVICE_KEY : 공공데이터포털(data.go.kr)에서 발급받은 인증키
//                            (Decoding 되지 않은 "Encoding" 키를 그대로 넣으면 됩니다)
// ------------------------------------------------------------------
const SERVICE_KEY = process.env.DATA_GO_KR_SERVICE_KEY || "";

const BASE_URL = "https://apis.data.go.kr/1613000/AptBasisInfoServiceV3";

/**
 * data.go.kr 스타일 API 공통 호출 함수
 * @param {string} path - 서비스 경로 (예: /getAphusBassInfoV3)
 * @param {Record<string, string|number|undefined>} params
 */
async function callDataGoKr(baseUrl, path, params) {
  if (!SERVICE_KEY) {
    throw new Error(
      "DATA_GO_KR_SERVICE_KEY 환경변수가 설정되어 있지 않습니다. 공공데이터포털(data.go.kr)에서 발급받은 인증키를 서버 환경변수로 등록해주세요."
    );
  }

  const url = new URL(baseUrl + path);
  url.searchParams.set("serviceKey", SERVICE_KEY);
  url.searchParams.set("_type", "json");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const res = await fetch(url.toString());
  const text = await res.text();

  if (!res.ok) {
    throw new Error(`API 호출 실패 (HTTP ${res.status}): ${text.slice(0, 500)}`);
  }

  // data.go.kr은 에러 시에도 200과 함께 XML을 반환하는 경우가 있어 JSON 파싱을 시도
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function textResult(data) {
  return {
    content: [
      {
        type: "text",
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function getServer() {
  const server = new McpServer(
    {
      name: "kapt-mcp-server",
      version: "1.0.0",
    },
    { capabilities: { tools: {} } }
  );

  // 1) 공동주택 기본정보 조회
  server.registerTool(
    "get_apt_basis_info",
    {
      title: "공동주택 기본정보 조회",
      description:
        "국토교통부 공동주택관리정보시스템(K-apt)에 등록된 단지의 기본정보(주소, 세대수, 동수, 난방방식, 관리방식 등)를 단지코드(kaptCode)로 조회합니다.",
      inputSchema: {
        kaptCode: z
          .string()
          .describe("K-apt 단지코드 (예: A10027875). 단지코드를 모르면 공공데이터포털의 '공동주택 단지 목록제공 서비스'로 먼저 조회해야 합니다."),
      },
    },
    async ({ kaptCode }) => {
      const data = await callDataGoKr(BASE_URL, "/getAphusBassInfoV3", { kaptCode });
      return textResult(data);
    }
  );

  // 2) 공동주택 상세정보 조회
  server.registerTool(
    "get_apt_detail_info",
    {
      title: "공동주택 상세정보 조회",
      description:
        "국토교통부 공동주택관리정보시스템(K-apt)에 등록된 단지의 상세정보(관리인원, 계약업체, 소독/청소/경비 관리방식, 승강기·주차 현황 등)를 단지코드(kaptCode)로 조회합니다.",
      inputSchema: {
        kaptCode: z.string().describe("K-apt 단지코드 (예: A10027875)"),
      },
    },
    async ({ kaptCode }) => {
      const data = await callDataGoKr(BASE_URL, "/getAphusDtlInfoV3", { kaptCode });
      return textResult(data);
    }
  );

  // 3) 범용 공공데이터포털(data.go.kr) API 호출 도구
  //    - 단지 목록 조회(AptListService3 등) 처럼 정확한 파라미터 스펙이
  //      활용신청 승인 후 발급되는 Swagger 문서에 따라 달라질 수 있는 API를
  //      유연하게 호출하기 위한 범용 도구입니다.
  server.registerTool(
    "call_data_go_kr_api",
    {
      title: "공공데이터포털 API 범용 호출",
      description:
        "공공데이터포털(data.go.kr)의 임의의 REST API를 호출합니다. 전체 요청주소(baseUrl, 예: https://apis.data.go.kr/1613000/AptListService3)와 오퍼레이션 경로(path, 예: /getSidoCodeListAptListV3), 쿼리 파라미터(params)를 직접 지정할 수 있습니다. serviceKey와 _type=json은 자동으로 추가됩니다. 정확한 파라미터명은 공공데이터포털에서 활용신청 승인 후 제공되는 Swagger 문서를 참고하세요.",
      inputSchema: {
        baseUrl: z
          .string()
          .describe("서비스 URL. 예: https://apis.data.go.kr/1613000/AptListService3"),
        path: z
          .string()
          .describe("오퍼레이션 경로. 예: /getSidoCodeListAptListV3"),
        params: z
          .record(z.union([z.string(), z.number()]))
          .optional()
          .describe("쿼리 파라미터 (serviceKey, _type 제외). 예: { pageNo: 1, numOfRows: 10, bjdCode: '11110' }"),
      },
    },
    async ({ baseUrl, path, params }) => {
      const data = await callDataGoKr(baseUrl, path, params || {});
      return textResult(data);
    }
  );

  return server;
}

const app = express();
app.use(express.json());

app.post("/mcp", async (req, res) => {
  try {
    const server = getServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless 모드
    });
    res.on("close", () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP 요청 처리 오류:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

app.get("/mcp", (_req, res) => {
  res.writeHead(405).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    })
  );
});

app.get("/", (_req, res) => {
  res.send("K-apt MCP server is running. MCP endpoint: POST /mcp");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`K-apt MCP server listening on port ${PORT}`);
  if (!SERVICE_KEY) {
    console.warn("경고: DATA_GO_KR_SERVICE_KEY 환경변수가 설정되지 않았습니다.");
  }
});
