# 안속아 L2 3일 운영표

## 실험 원칙

- 실제 참가자 20명, 3일.
- 보상·경품·돈을 제공하지 않는다.
- 이름·전화번호 대신 `P01`~`P20` 코드만 사용한다.
- 참가자는 3일 동안 같은 브라우저와 자기 링크를 사용한다.
- 자동 QA 데이터와 운영자 플레이는 실측에서 제외한다.

## 참가자에게 보낼 첫 메시지

> 1분짜리 가격감각 게임을 테스트 중이야. 가입이나 결제는 없고, 오늘부터 3일 동안 하루 한 번만 같은 링크로 풀어줘. 정답을 잘 맞히는 것보다 실제로 다시 하고 싶은지가 더 중요해.

## 3일 일정

1. **1일차**: 각 참가자에게 본인 코드 링크를 보낸다.
2. **2일차**: 새 설명 없이 “오늘 문제도 열렸어”와 같은 링크만 다시 보낸다.
3. **3일차**: 같은 링크로 플레이하게 한 뒤 export 링크를 열어 `Export JSON` 파일을 보내 달라고 요청한다.
4. 마지막으로 아래 질문을 정확히 한 번 묻는다.

> 이 게임을 내일부터 더 이상 할 수 없다면 아쉬울 것 같나요? `예 / 아니오`

`예` 비율 50% 이상을 통과로 본다.

## 참가자 링크

| 코드 | 플레이 링크 | 3일차 export 링크 |
|---|---|---|
| P01 | <https://hoonsikim.github.io/ansoka/?pid=P01> | <https://hoonsikim.github.io/ansoka/?pid=P01&debug=1> |
| P02 | <https://hoonsikim.github.io/ansoka/?pid=P02> | <https://hoonsikim.github.io/ansoka/?pid=P02&debug=1> |
| P03 | <https://hoonsikim.github.io/ansoka/?pid=P03> | <https://hoonsikim.github.io/ansoka/?pid=P03&debug=1> |
| P04 | <https://hoonsikim.github.io/ansoka/?pid=P04> | <https://hoonsikim.github.io/ansoka/?pid=P04&debug=1> |
| P05 | <https://hoonsikim.github.io/ansoka/?pid=P05> | <https://hoonsikim.github.io/ansoka/?pid=P05&debug=1> |
| P06 | <https://hoonsikim.github.io/ansoka/?pid=P06> | <https://hoonsikim.github.io/ansoka/?pid=P06&debug=1> |
| P07 | <https://hoonsikim.github.io/ansoka/?pid=P07> | <https://hoonsikim.github.io/ansoka/?pid=P07&debug=1> |
| P08 | <https://hoonsikim.github.io/ansoka/?pid=P08> | <https://hoonsikim.github.io/ansoka/?pid=P08&debug=1> |
| P09 | <https://hoonsikim.github.io/ansoka/?pid=P09> | <https://hoonsikim.github.io/ansoka/?pid=P09&debug=1> |
| P10 | <https://hoonsikim.github.io/ansoka/?pid=P10> | <https://hoonsikim.github.io/ansoka/?pid=P10&debug=1> |
| P11 | <https://hoonsikim.github.io/ansoka/?pid=P11> | <https://hoonsikim.github.io/ansoka/?pid=P11&debug=1> |
| P12 | <https://hoonsikim.github.io/ansoka/?pid=P12> | <https://hoonsikim.github.io/ansoka/?pid=P12&debug=1> |
| P13 | <https://hoonsikim.github.io/ansoka/?pid=P13> | <https://hoonsikim.github.io/ansoka/?pid=P13&debug=1> |
| P14 | <https://hoonsikim.github.io/ansoka/?pid=P14> | <https://hoonsikim.github.io/ansoka/?pid=P14&debug=1> |
| P15 | <https://hoonsikim.github.io/ansoka/?pid=P15> | <https://hoonsikim.github.io/ansoka/?pid=P15&debug=1> |
| P16 | <https://hoonsikim.github.io/ansoka/?pid=P16> | <https://hoonsikim.github.io/ansoka/?pid=P16&debug=1> |
| P17 | <https://hoonsikim.github.io/ansoka/?pid=P17> | <https://hoonsikim.github.io/ansoka/?pid=P17&debug=1> |
| P18 | <https://hoonsikim.github.io/ansoka/?pid=P18> | <https://hoonsikim.github.io/ansoka/?pid=P18&debug=1> |
| P19 | <https://hoonsikim.github.io/ansoka/?pid=P19> | <https://hoonsikim.github.io/ansoka/?pid=P19&debug=1> |
| P20 | <https://hoonsikim.github.io/ansoka/?pid=P20> | <https://hoonsikim.github.io/ansoka/?pid=P20&debug=1> |

## 결과 합산

참가자별로 가장 최신 JSON 하나만 `ansoka-exports/`에 모은 뒤 실행한다.

```bash
node tools/summarize-exports.mjs ./ansoka-exports
```

## 사전 판정선

| 지표 | GO |
|---|---:|
| 실제 참가자 | 20명 이상 |
| 첫 답변 세션 비율 | 80% 이상 |
| 5문제 완주 세션 비율 | 65% 이상 |
| 3일 중 2일 이상 완주 참가자 | 30% 이상 |
| 결과 공유 세션 비율 | 8% 이상 |
| “없어지면 아쉽다” `예` | 50% 이상 |
| 완주시간 중앙값 | 90초 이하 |

두 번 개선한 뒤에도 완주율 50% 미만이거나 2일 이상 재방문이 15% 미만이면 L3 앱 스캐폴드를 만들지 않는다.
