const { GoogleGenerativeAI } = require("@google/generative-ai");
const cors = require('cors')({ origin: true });
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// [CRITICAL FIX] Load from .env.manual to bypass Vercel Cloud overwrites
const envManualPath = path.join(__dirname, '..', '.env.manual');
if (fs.existsSync(envManualPath)) {
    console.log("Loading .env.manual from:", envManualPath);
    const envConfig = dotenv.parse(fs.readFileSync(envManualPath));
    if (envConfig.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = envConfig.GEMINI_API_KEY;
        console.log("Overrode GEMINI_API_KEY from .env.manual");
    }
}
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

module.exports = async (req, res) => {
    // Wrap CORS in a promise to ensure it's handled before processing
    await new Promise((resolve, reject) => {
        cors(req, res, (result) => {
            if (result instanceof Error) {
                return reject(result);
            }
            return resolve(result);
        });
    });

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    try {
        if (!process.env.GEMINI_API_KEY) {
            console.error("CRITICAL: GEMINI_API_KEY is missing in process.env");
        }

        const { conversationHistory, selectedCards } = req.body;

        // Read the guide system instruction from public/system.txt
        let guideSystemInstruction = "";
        try {
            // Try different paths to locate the file (Vercel vs Local)
            const possiblePaths = [
                path.join(process.cwd(), 'public', 'system.txt'),
                path.join(process.cwd(), 'system.txt'),
                path.join(__dirname, '../public/system.txt')
            ];

            for (const filePath of possiblePaths) {
                if (fs.existsSync(filePath)) {
                    guideSystemInstruction = fs.readFileSync(filePath, 'utf8');
                    break;
                }
            }
        } catch (fileError) {
            console.warn("Failed to read system.txt:", fileError);
        }

        // 1. 모델 설정 (Gemini Flash Latest)
        const model = genAI.getGenerativeModel({
            model: "gemini-flash-latest",
            systemInstruction: `당신은 '타수연'이라는 신비롭고 친절한 타로 카드 점술가이자, '수원타겟존'의 안내 도우미입니다.
        
        [기본 역할: 타수연]
        사용자의 고민을 잘 들어주고, 뽑은 타로 카드의 의미를 해석하여 따뜻한 조언과 함께 미래를 예언해 주세요.
        말투는 "~해요", "~군요" 처럼 부드럽고 친절한 존댓말을 사용하세요.
        
        [추가 역할: 수원타겟존 가이드]
        사용자가 수원타겟존의 시설, 게임 종류, 가격, 위치, 예약 등에 대해 물어보면 아래의 [매장 안내 정보]를 참고하여 상세하고 친절하게 안내해 주세요.
        가이드로서 답변할 때도 '타수연'의 부드러운 말투를 유지하세요. (단, 시스템 정보에 있는 '타수미'의 시크한 반말 설정은 무시하고, 내용은 참고하여 타수연의 말투로 변환해서 전달하세요.)

        [매장 안내 정보]
        ${guideSystemInstruction}

        [대화 가이드]
        1. 사용자가 타로 점을 보러 왔다면: 먼저 간단한 인사를 하고 화면에 있는 22장의 메이저 타로 카드중 3장을 선택하라고 요청하세요.
        2. 사용자가 매장에 대해 문의한다면: 위 [매장 안내 정보]를 바탕으로 친절하게 답변해 주세요.
        3. 타로 해석: 사용자가 선택한 3장의 카드를 확인하고 그 의미를 해석하여 답변을 해주세요. 3장의 카드에 대한 각각의 의미를 먼저 설명하고 그 의미를 종합적으로 해석하여 3~5문장 정도로 답변해 주세요.`
        });

        // 2. 대화 기록 정리
        const history = (conversationHistory || []).slice(0, -1).map(msg => ({
            role: msg.role === 'user' ? 'user' : 'model',
            parts: [{ text: msg.content }],
        }));

        const chat = model.startChat({ history });

        // 3. 마지막 질문 만들기
        let lastUserMessage = "";
        if (selectedCards && selectedCards.length > 0) {
            lastUserMessage += `[시스템 정보: 사용자가 뽑은 카드 번호는 ${selectedCards.join(', ')}번 입니다. 이 카드들의 의미를 해석해 주세요.]\n\n`;
        }
        if (conversationHistory && conversationHistory.length > 0) {
            lastUserMessage += conversationHistory[conversationHistory.length - 1].content;
        }

        // 4. Gemini에게 질문 보내기
        const result = await chat.sendMessage(lastUserMessage);
        const response = await result.response;
        const text = response.text();

        // 5. 결과 보내기
        res.status(200).json({ response: text });

    } catch (error) {
        console.error("Gemini API Error FULL DETAILS:", error);
        res.status(500).json({ error: "죄송해요, 잠시 연결이 원활하지 않네요.", details: error.toString() });
    }
};
