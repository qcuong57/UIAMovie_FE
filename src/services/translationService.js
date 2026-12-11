import axiosInstance from '../config/axios';
import { getApiErrorMessage } from '../utils/apiError';

const translationService = {
  translateToVietnamese: async (text) => {
    try {
      const response = await axiosInstance.post('/translation', {
        text,
        sourceLanguage: 'auto',
        targetLanguage: 'vi',
      });
      const translatedText = response?.data?.text;
      if (typeof translatedText !== 'string' || !translatedText.trim()) {
        throw new Error('Máy chủ không trả về nội dung đã dịch.');
      }
      return translatedText.trim();
    } catch (error) {
      throw new Error(getApiErrorMessage(error, 'Không thể dịch nội dung. Vui lòng thử lại.'));
    }
  },
};

export default translationService;
