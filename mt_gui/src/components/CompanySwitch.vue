<template>
  <view class="company-switch">
    <fui-bottom-popup :show="show" z-index="1005" @close="close">
      <view class="company-popup">
        <view class="popup-title">切换公司</view>
        <view class="popup-tip">点击公司即可切换，也可以维护所属公司</view>
        <list-show v-if="show" ref="permitted_companies" v-model="permitted_companies"
          :fetch_function="get_permitted_companies" search_key="name" height="42vh">
          <view v-for="item in permitted_companies" :key="item.id" class="company-item"
            :class="{ 'company-item-current': item.id === currentCompanyId }" @tap="switch_company(item)">
            <view class="company-item-main">
              <fui-icon :name="item.id === currentCompanyId ? 'check' : 'community'" size="34"
                :color="item.id === currentCompanyId ? '#465CFF' : '#8A94A6'"></fui-icon>
              <text class="company-name">{{ item.name }}</text>
            </view>
            <text v-if="item.id === currentCompanyId" class="current-label">当前公司</text>
            <text v-else class="remove-label" @tap.stop="remove_company(item)">移出</text>
          </view>
        </list-show>
        <view class="add-company-btn" @tap="show_company_add = true">
          <fui-icon name="plus" size="32" color="#465CFF"></fui-icon>
          <text>添加所属公司</text>
        </view>
      </view>
    </fui-bottom-popup>

    <fui-bottom-popup :show="show_company_add" z-index="1006" @close="show_company_add = false">
      <view class="company-popup">
        <view class="popup-title">添加所属公司</view>
        <view class="popup-tip">搜索并点击公司，将其加入所属公司列表</view>
        <list-show v-if="show_company_add" v-model="company_candidates" :fetch_function="get_all_companies"
          search_key="name" server_search height="48vh">
          <view v-for="item in company_candidates" :key="item.id" class="company-item" @tap="add_company(item)">
            <view class="company-item-main">
              <fui-icon name="community" size="34" color="#8A94A6"></fui-icon>
              <text class="company-name">{{ item.name }}</text>
            </view>
            <fui-icon name="plus" size="32" color="#465CFF"></fui-icon>
          </view>
        </list-show>
      </view>
    </fui-bottom-popup>
  </view>
</template>

<script>
import ListShow from './ListShow.vue'

export default {
  name: 'CompanySwitch',
  components: {
    'list-show': ListShow
  },
  props: {
    show: {
      type: Boolean,
      default: false
    },
    currentCompanyId: {
      type: Number,
      default: 0
    }
  },
  data: function () {
    return {
      permitted_companies: [],
      company_candidates: [],
      show_company_add: false,
      operating: false
    }
  },
  watch: {
    show: function (value) {
      if (!value) {
        this.show_company_add = false
      }
    }
  },
  methods: {
    close: function () {
      this.show_company_add = false
      this.$emit('close')
    },
    get_permitted_companies: async function (pageNo) {
      const res = await this.$send_req('/global/get_permitted_companies', { pageNo: pageNo })
      return res.companies
    },
    get_all_companies: async function (pageNo, fetchParams, fetchOptions) {
      const req = { pageNo: pageNo }
      if (fetchOptions && fetchOptions.search_key) {
        req.search_key = fetchOptions.search_key
      }
      const res = await this.$send_req('/global/company_get_all', req)
      return res.all_company
    },
    refresh_permitted_companies: function () {
      this.$nextTick(() => {
        if (this.$refs.permitted_companies) {
          this.$refs.permitted_companies.refresh()
        }
      })
    },
    switch_company: async function (company) {
      if (this.operating || company.id === this.currentCompanyId) {
        return
      }
      this.operating = true
      try {
        await this.$send_req('/global/switch_company', { id: company.id })
        await this.$init_self()
        this.$emit('switched', uni.getStorageSync('self_info'))
      } finally {
        this.operating = false
      }
    },
    add_company: async function (company) {
      if (this.operating) {
        return
      }
      this.operating = true
      try {
        await this.$send_req('/global/add_permitted_company', { id: company.id })
        this.show_company_add = false
        this.refresh_permitted_companies()
        uni.showToast({ title: '添加成功', icon: 'success' })
      } finally {
        this.operating = false
      }
    },
    remove_company: function (company) {
      if (this.operating || company.id === this.currentCompanyId) {
        return
      }
      uni.showModal({
        title: '移出所属公司',
        content: `确认移出“${company.name}”？`,
        success: async (res) => {
          if (!res.confirm) {
            return
          }
          this.operating = true
          try {
            await this.$send_req('/global/remove_permitted_company', { id: company.id })
            this.refresh_permitted_companies()
            uni.showToast({ title: '已移出', icon: 'success' })
          } finally {
            this.operating = false
          }
        }
      })
    }
  }
}
</script>

<style scoped>
.company-popup {
  padding: 28rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
}

.popup-title {
  color: #1A1F36;
  font-size: 34rpx;
  font-weight: 700;
  text-align: center;
}

.popup-tip {
  margin: 10rpx 0 16rpx;
  color: #8A94A6;
  font-size: 24rpx;
  text-align: center;
}

.company-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  min-height: 96rpx;
  margin: 0 20rpx 12rpx;
  padding: 18rpx 22rpx;
  background: #F7F8FC;
  border: 1rpx solid #EEF0F6;
  border-radius: 18rpx;
  box-sizing: border-box;
}

.company-item-current {
  background: #EEF1FF;
  border-color: #DDE3FF;
}

.company-item-main {
  display: flex;
  flex: 1;
  flex-direction: row;
  align-items: center;
  min-width: 0;
}

.company-name {
  flex: 1;
  margin-left: 16rpx;
  color: #2D3748;
  font-size: 27rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.current-label,
.remove-label {
  flex-shrink: 0;
  margin-left: 16rpx;
  font-size: 24rpx;
}

.current-label {
  color: #465CFF;
}

.remove-label {
  padding: 8rpx 0 8rpx 16rpx;
  color: #FF4D4F;
}

.add-company-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  height: 88rpx;
  margin: 20rpx;
  color: #465CFF;
  font-size: 28rpx;
  font-weight: 600;
  background: #EEF1FF;
  border-radius: 44rpx;
}

.add-company-btn text {
  margin-left: 10rpx;
}
</style>
