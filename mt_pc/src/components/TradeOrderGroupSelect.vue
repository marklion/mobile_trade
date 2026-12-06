<template>
  <el-select v-model="selected_id" :placeholder="placeholder" :disabled="disabled" clearable filterable :filter-method="search_item" @change="handle_change">
    <page-content ref="group_options" body_key="groups" req_url="/trade/trade_order_group_search" :search_input="search_input" :search_key="['name']" :enable="true">
      <template #default="slotProps">
        <el-option v-for="item in slotProps.content" :key="item.id" :label="`#${item.id} ${item.name}`" :value="item.id" />
      </template>
    </page-content>
  </el-select>
</template>

<script>
import PageContent from '@/components/PageContent.vue'

export default {
    name: 'TradeOrderGroupSelect',
    components: {
        'page-content': PageContent
    },
    props: {
        value: {
            type: [Number, String],
            default: ''
        },
        placeholder: {
            type: String,
            default: '请选择采销组合'
        },
        disabled: {
            type: Boolean,
            default: false
        }
    },
    data: function() {
        return {
            selected_id: this.value,
            search_input: '',
            search_timer: null
        }
    },
    watch: {
        value: function(newValue) {
            this.selected_id = newValue
        }
    },
    beforeDestroy: function() {
        if (this.search_timer) {
            clearTimeout(this.search_timer)
        }
    },
    methods: {
        handle_change: function(value) {
            this.$emit('input', value)
            this.$emit('change', value)
        },
        search_item: function(input) {
            this.search_input = input
            if (this.search_timer) {
                clearTimeout(this.search_timer)
            }
            this.search_timer = setTimeout(() => {
                if (!this.$refs.group_options) {
                    return
                }
                if (this.search_input) {
                    this.$refs.group_options.do_search()
                } else {
                    this.$refs.group_options.cancel_search(1)
                }
            }, 500)
        }
    }
}
</script>

<style scoped>
.el-select {
    width: 100%;
}
</style>
