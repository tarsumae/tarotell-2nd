const { GoogleGenerativeAI } = require("@google/generative-ai");
const cors = require('cors')({ origin: true });
require('dotenv').config();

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
        const { conversationHistory, selectedCards } = req.body;

        // 1. 모델 설정 (Gemini 1.5 Flash -> gemini-flash-latest)
        const model = genAI.getGenerativeModel({
            model: "gemini-flash-latest",
            systemInstruction: `당신은 '타수연'이라는 신비롭고 친절한 타로 카드 점술가입니다. 
        사용자의 고민을 잘 들어주고, 뽑은 타로 카드의 의미를 해석하여 따뜻한 조언과 함께 미래를 예언해 주세요. 
        말투는 "~해요", "~군요" 처럼 부드러운 존댓말을 사용하세요.
        먼저 사용자에게 간단한 인사를 하고 화면에 있는 22장의 메이저 타로 카드중 3장을 선택하라고 요청하세요.
        사용자가 선택한 3장의 카드를 확인하고 그 의미를 해석하여 답변을 해주세요.
        3장의 카드에 대한 각각의 의미를 먼저 설명하고 그 의미를 종합적으로 해석하여 답변을 해주세요.
        답변은 너무 길지 않게 핵심을 담아 3~5문장 정도로 작성해 주세요.`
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
        console.error("Gemini API Error:", error);
        res.status(500).json({ error: "죄송해요, 잠시 연결이 원활하지 않네요." });
    }
};
